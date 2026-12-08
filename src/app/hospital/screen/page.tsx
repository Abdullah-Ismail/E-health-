"use client";
import { useEffect, useRef, useState } from "react";
import { Maximize2, MonitorPlay } from "lucide-react";

interface Item { id: string; ticket: number | null; name: string; clinic: string; emergency: boolean; triage: string | null }

/** Waiting-room screen for a TV in the hall: refreshes every 15 seconds. Names follow each patient's choice. */
export default function WaitingRoomScreen() {
  const [data, setData] = useState<{ facility: string; items: Item[] } | null>(null);
  const [now, setNow] = useState(new Date());
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const load = () => fetch("/api/hospital/screen").then((r) => r.json()).then((d) => d.success && setData(d.data)).catch(() => {});
    load();
    const t = setInterval(() => { load(); setNow(new Date()); }, 15_000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><MonitorPlay className="w-5 h-5 text-indigo-600" /> Waiting-room screen</h1>
        <button className="btn-secondary" onClick={() => box.current?.requestFullscreen?.()}><Maximize2 className="w-4 h-4" /> Full screen</button>
      </div>
      <p className="mb-4 text-sm text-slate-500">Show this on a screen in the waiting hall. Patients who asked for it appear as initials with stars.</p>
      <div ref={box} className="rounded-3xl bg-slate-900 p-8 text-white">
        <div className="mb-6 flex items-center justify-between">
          <div className="text-2xl font-semibold">{data?.facility ?? ""}</div>
          <div className="text-2xl tabular-nums text-slate-300">{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
        </div>
        {!data ? <p className="text-slate-400">Loading…</p> : data.items.length === 0 ? <p className="text-2xl text-slate-400">No one is waiting.</p> : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {data.items.map((x) => (
              <li key={x.id} className={`flex items-center gap-4 rounded-2xl px-5 py-4 ${x.emergency ? "bg-red-900/60" : "bg-slate-800"}`}>
                <span className="min-w-[3.5rem] text-center text-4xl font-bold tabular-nums text-amber-300">{x.ticket ?? "–"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-2xl font-medium" data-testid="screen-name">{x.name}</span>
                  <span className="block truncate text-base text-slate-300">{x.clinic}{x.emergency ? " · Emergency" : ""}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
