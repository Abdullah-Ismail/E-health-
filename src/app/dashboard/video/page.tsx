"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Mic, MicOff, Video as VideoIcon, VideoOff, Phone, MonitorUp, Calendar } from "lucide-react";
import { format } from "date-fns";
import type { Room, LocalVideoTrack, LocalAudioTrack, RemoteParticipant, RemoteTrack, LocalTrack } from "twilio-video";

interface ApptRow {
  id: string; type: string; status: string; scheduled_at: string;
  doctor_first_name: string; doctor_last_name: string; specialization: string;
}

function attachTrack(track: RemoteTrack, el: HTMLDivElement) {
  if (track.kind === "video" || track.kind === "audio") {
    el.appendChild(track.attach());
  }
}

function VideoConsult() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const appointmentId = searchParams.get("appointmentId");

  const [phase, setPhase] = useState<"idle" | "connecting" | "connected" | "ended" | "error">("idle");
  const [error, setError] = useState("");
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [remoteName, setRemoteName] = useState("");
  const [remoteLeft, setRemoteLeft] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [joinable, setJoinable] = useState<ApptRow[]>([]);

  const roomRef = useRef<Room | null>(null);
  const screenTrackRef = useRef<LocalVideoTrack | null>(null);
  const localRef = useRef<HTMLDivElement>(null);
  const remoteRef = useRef<HTMLDivElement>(null);

  // Without an appointmentId: list telemedicine appointments the user could join
  useEffect(() => {
    if (appointmentId) return;
    fetch("/api/appointments").then(r => r.json()).then(d => {
      if (d.success) {
        setJoinable(d.data.filter((a: ApptRow) =>
          a.type === "telemedicine" && ["confirmed", "pending"].includes(a.status) &&
          new Date(a.scheduled_at).getTime() > Date.now() - 60 * 60 * 1000
        ));
      }
    });
  }, [appointmentId]);

  useEffect(() => {
    if (phase !== "connected") return;
    const t = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  const handleParticipant = useCallback((participant: RemoteParticipant) => {
    setRemoteName(participant.identity.split(" - ")[0]);
    setRemoteLeft(false);
    participant.tracks.forEach(pub => {
      if (pub.isSubscribed && pub.track && remoteRef.current) attachTrack(pub.track, remoteRef.current);
    });
    participant.on("trackSubscribed", (track: RemoteTrack) => {
      if (remoteRef.current) attachTrack(track, remoteRef.current);
    });
  }, []);

  const connect = useCallback(async () => {
    if (!appointmentId) return;
    setPhase("connecting"); setError("");
    try {
      const res = await fetch(`/api/video/token?appointmentId=${appointmentId}`, { method: "POST" });
      const data = await res.json();
      if (!data.success) { setError(data.error || "Could not join the call"); setPhase("error"); return; }

      const Video = await import("twilio-video");
      const room = await Video.connect(data.data.token, {
        name: data.data.roomName,
        audio: true,
        video: { width: 1280, height: 720 },
      });
      roomRef.current = room;

      // Local preview
      if (localRef.current) {
        localRef.current.innerHTML = "";
        room.localParticipant.videoTracks.forEach(pub => {
          if (pub.track && localRef.current) localRef.current.appendChild(pub.track.attach());
        });
      }

      room.participants.forEach(handleParticipant);
      room.on("participantConnected", handleParticipant);
      room.on("participantDisconnected", () => {
        setRemoteLeft(true);
        if (remoteRef.current) remoteRef.current.innerHTML = "";
      });
      room.on("disconnected", (r) => {
        r.localParticipant.tracks.forEach(pub => {
          const track = pub.track as LocalTrack | null;
          if (track && (track.kind === "audio" || track.kind === "video")) {
            (track as LocalAudioTrack | LocalVideoTrack).stop();
            (track as LocalAudioTrack | LocalVideoTrack).detach().forEach(el => el.remove());
          }
        });
        setPhase("ended");
      });

      setPhase("connected");
    } catch (err) {
      console.error("Video connect error:", err);
      setError("Could not connect — check your camera and microphone permissions.");
      setPhase("error");
    }
  }, [appointmentId, handleParticipant]);

  // Clean up on unmount
  useEffect(() => () => { roomRef.current?.disconnect(); }, []);

  function toggleMic() {
    const room = roomRef.current;
    if (!room) return;
    room.localParticipant.audioTracks.forEach(pub => {
      if (mic) pub.track.disable(); else pub.track.enable();
    });
    setMic(m => !m);
  }

  function toggleCam() {
    const room = roomRef.current;
    if (!room) return;
    room.localParticipant.videoTracks.forEach(pub => {
      if (pub.track === screenTrackRef.current) return; // don't touch the screen share
      if (cam) pub.track.disable(); else pub.track.enable();
    });
    setCam(c => !c);
  }

  async function toggleScreenShare() {
    const room = roomRef.current;
    if (!room) return;
    const Video = await import("twilio-video");
    if (sharing && screenTrackRef.current) {
      room.localParticipant.unpublishTrack(screenTrackRef.current);
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
      setSharing(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = new Video.LocalVideoTrack(stream.getVideoTracks()[0], { name: "screen", logLevel: "off" });
      await room.localParticipant.publishTrack(track);
      screenTrackRef.current = track;
      setSharing(true);
      stream.getVideoTracks()[0].addEventListener("ended", () => {
        if (screenTrackRef.current) {
          room.localParticipant.unpublishTrack(screenTrackRef.current);
          screenTrackRef.current = null;
        }
        setSharing(false);
      });
    } catch { /* user cancelled the share dialog */ }
  }

  function endCall() {
    roomRef.current?.disconnect();
    router.push("/dashboard/appointments");
  }

  const timer = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

  // ── no appointment selected: picker ──
  if (!appointmentId) {
    return (
      <div className="p-8 max-w-2xl">
        <h1 className="text-2xl font-bold text-slate-900 mb-1">Video consultation</h1>
        <p className="text-slate-500 text-sm mb-6">Choose a telemedicine appointment to join</p>
        {joinable.length === 0 ? (
          <div className="card text-center py-14">
            <VideoIcon className="w-10 h-10 text-slate-200 mx-auto mb-3" />
            <p className="text-sm text-slate-500 mb-4">You have no telemedicine appointments coming up.</p>
            <Link href="/dashboard/appointments" className="btn-primary inline-flex">Book an appointment</Link>
          </div>
        ) : (
          <div className="space-y-3">
            {joinable.map(a => (
              <div key={a.id} className="card flex items-center gap-4">
                <div className="rounded-xl bg-blue-50 p-3"><VideoIcon className="w-5 h-5 text-blue-600" /></div>
                <div className="flex-1">
                  <div className="font-semibold text-slate-900">Dr. {a.doctor_first_name} {a.doctor_last_name}</div>
                  <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                    <Calendar className="w-3 h-3" /> {format(new Date(a.scheduled_at), "EEE d MMM 'at' HH:mm")} · {a.specialization}
                  </div>
                </div>
                <Link href={`/dashboard/video?appointmentId=${a.id}`} className="btn-primary text-xs px-4 py-2">Open room</Link>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── ended ──
  if (phase === "ended") {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-900">
        <div className="text-center text-white">
          <Phone className="w-10 h-10 mx-auto mb-3 text-slate-400" />
          <h2 className="text-lg font-semibold">Call ended</h2>
          <p className="text-sm text-slate-400 mt-1 mb-5">Duration: {timer}</p>
          <Link href="/dashboard/appointments" className="btn-primary">Back to appointments</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-slate-900">
      {/* Stage */}
      <div className="relative flex-1 overflow-hidden">
        {/* Remote video fills the stage */}
        <div ref={remoteRef} className="absolute inset-0 [&>video]:h-full [&>video]:w-full [&>video]:object-cover" />

        {phase !== "connected" && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center text-white max-w-sm px-4">
              <VideoIcon className="w-10 h-10 mx-auto mb-3 text-slate-500" />
              {phase === "idle" && (
                <>
                  <h2 className="text-lg font-semibold mb-1">Ready to join?</h2>
                  <p className="text-sm text-slate-400 mb-5">Your camera and microphone will turn on when you join.</p>
                  <button onClick={connect} className="btn-primary mx-auto">Join call</button>
                </>
              )}
              {phase === "connecting" && <p className="text-sm text-slate-300 animate-pulse">Connecting to the room…</p>}
              {phase === "error" && (
                <>
                  <p className="text-sm text-red-400 mb-4">{error}</p>
                  <div className="flex gap-2 justify-center">
                    <button onClick={connect} className="btn-primary">Try again</button>
                    <Link href="/dashboard/appointments" className="btn-secondary">Back</Link>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {phase === "connected" && !remoteName && !remoteLeft && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <p className="text-sm text-slate-300 bg-slate-800/80 rounded-xl px-4 py-2">Waiting for your doctor to join…</p>
          </div>
        )}
        {remoteLeft && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <p className="text-sm text-slate-200 bg-slate-800/80 rounded-xl px-4 py-2">
              {remoteName || "The other participant"} has left the call
            </p>
          </div>
        )}

        {/* Local preview (PiP) */}
        <div className="absolute bottom-4 right-4 h-36 w-52 overflow-hidden rounded-xl border-2 border-slate-700 bg-slate-800 shadow-lg
                        [&>video]:h-full [&>video]:w-full [&>video]:object-cover">
          <div ref={localRef} className="h-full w-full" />
          {!cam && <div className="absolute inset-0 flex items-center justify-center bg-slate-800 text-xs text-slate-400">Camera off</div>}
        </div>

        {/* Header */}
        <div className="absolute top-4 left-4 flex items-center gap-3 text-white">
          <span className="rounded-lg bg-slate-800/80 px-3 py-1.5 text-xs">{remoteName ? `With ${remoteName}` : "Video consultation"}</span>
          {phase === "connected" && <span className="rounded-lg bg-slate-800/80 px-3 py-1.5 text-xs font-mono">{timer}</span>}
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-center gap-3 bg-slate-950 py-4">
        <button onClick={toggleMic} disabled={phase !== "connected"}
          className={`rounded-full p-3.5 transition ${mic ? "bg-slate-700 text-white hover:bg-slate-600" : "bg-red-500 text-white"}`}
          title={mic ? "Mute microphone" : "Unmute"}>
          {mic ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
        </button>
        <button onClick={toggleCam} disabled={phase !== "connected"}
          className={`rounded-full p-3.5 transition ${cam ? "bg-slate-700 text-white hover:bg-slate-600" : "bg-red-500 text-white"}`}
          title={cam ? "Turn camera off" : "Turn camera on"}>
          {cam ? <VideoIcon className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
        </button>
        <button onClick={toggleScreenShare} disabled={phase !== "connected"}
          className={`rounded-full p-3.5 transition ${sharing ? "bg-health-600 text-white" : "bg-slate-700 text-white hover:bg-slate-600"}`}
          title={sharing ? "Stop sharing" : "Share your screen"}>
          <MonitorUp className="w-5 h-5" />
        </button>
        <button onClick={endCall} className="rounded-full bg-red-600 px-7 py-3.5 text-white hover:bg-red-700 transition" title="End call">
          <Phone className="w-5 h-5 rotate-[135deg]" />
        </button>
      </div>
    </div>
  );
}

export default function VideoPage() {
  return (
    <Suspense>
      <VideoConsult />
    </Suspense>
  );
}
