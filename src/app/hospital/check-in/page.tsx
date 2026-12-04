"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { ContactRound, Search, UserCheck, ShieldCheck, Siren, Stethoscope, CalendarCheck, Clock, ArrowRight, X } from "lucide-react";

interface Lookup {
  facility: { id: string; name: string | null };
  patient: {
    id: string; nationalId: string; firstName: string; lastName: string; gender: string; dateOfBirth: string; age: number;
    district: string | null; phoneMasked: string | null; familyDoctor: string | null; familyFacility: string | null;
  };
  hasAccess: boolean;
  bookings: { id: string; scheduledAt: string; status: string; reason: string; checkedInAt: string | null; doctor: string; specialization: string }[];
}
interface QueueRow {
  id: string; patient_id: string; checked_in_at: string; encounter_type: string; reason: string; status: string;
  first_name: string; last_name: string; gender: string; age: number;
  doctor_first_name: string; doctor_last_name: string; specialization: string;
}

interface DoctorOpt { id: string; first_name: string; last_name: string; specialization: string; today: number }

const digitsOnly = (s: string) => s.replace(/\D/g, "").slice(0, 12);
const grouped = (d: string) => d.replace(/(\d{4})(?=\d)/g, "$1 ");

export default function HospitalCheckInPage() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [nid, setNid] = useState("");
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Lookup | null>(null);

  const [bookingId, setBookingId] = useState<string>("");
  const [encounter, setEncounter] = useState<"outpatient" | "emergency">("outpatient");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const [doctorId, setDoctorId] = useState("");
  const [doctors, setDoctors] = useState<DoctorOpt[]>([]);
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [facilityName, setFacilityName] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    const d = await fetch("/api/hospital/check-in").then(r => r.json()).catch(() => null);
    if (d?.success) { setQueue(d.data.items); setFacilityName(d.data.facility?.name ?? null); }
  }, []);
  useEffect(() => {
    loadQueue(); inputRef.current?.focus();
    fetch("/api/hospital/doctors").then(r => r.json())
      .then(d => { if (d.success) setDoctors(d.data.filter((x: DoctorOpt & { is_active: boolean }) => x.is_active)); }).catch(() => {});
  }, [loadQueue]);

  async function lookup(e?: React.FormEvent) {
    e?.preventDefault();
    setError(""); setResult(null);
    if (nid.length !== 12) { setError("Enter all 12 digits of the national ID"); return; }
    setLooking(true);
    const d = await fetch("/api/hospital/check-in/lookup", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nationalId: nid }),
    }).then(r => r.json()).catch(() => ({ success: false, error: "Network error" }));
    setLooking(false);
    if (!d.success) { setError(d.fields?.nationalId || d.error || "Lookup failed"); return; }
    setResult(d.data);
    const open = d.data.bookings.find((b: Lookup["bookings"][number]) => !b.checkedInAt);
    setBookingId(open?.id ?? "");
    setReason(open?.reason ?? "");
    setEncounter("outpatient");
  }

  async function checkIn() {
    if (!result) return;
    if (!bookingId && !reason.trim()) { setError("Enter the reason for the visit (chief complaint)"); return; }
    if (!bookingId && !doctorId) { setError("Choose the doctor who will see this patient"); return; }
    setSaving(true); setError("");
    const d = await fetch("/api/hospital/check-in", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nationalId: nid, patientId: result.patient.id, encounterType: encounter,
        reason: reason.trim() || "Booked visit", appointmentId: bookingId || undefined,
        doctorId: bookingId ? undefined : doctorId,
      }),
    }).then(r => r.json()).catch(() => ({ success: false, error: "Network error" }));
    setSaving(false);
    if (!d.success) { setError(d.error || "Check-in failed"); return; }
    router.push(`/hospital/patients/${result.patient.id}?checkedIn=${d.data.mode}`);
  }

  function reset() { setResult(null); setNid(""); setError(""); setReason(""); setBookingId(""); inputRef.current?.focus(); }

  return (
    <div className="p-8 max-w-5xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Front desk check-in</h1>
        <p className="text-slate-500 text-sm mt-1">
          Enter the national ID from the patient&apos;s card to check them in{facilityName ? <> at <span className="font-medium text-slate-700">{facilityName}</span></> : ""}.
          Checking in opens their shared national record to your facility, so you can see their history from every hospital and clinic and add test results.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <form onSubmit={lookup} className="card">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-2" htmlFor="nid">
              <ContactRound className="w-4 h-4 text-indigo-600" /> National ID (12 digits)
            </label>
            <div className="flex gap-2">
              <input id="nid" ref={inputRef} inputMode="numeric" autoComplete="off" value={grouped(nid)}
                onChange={e => { setNid(digitsOnly(e.target.value)); setResult(null); }}
                placeholder="0000 0000 0000"
                className="flex-1 rounded-xl border border-slate-200 px-4 py-3 font-mono text-lg tracking-widest outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400" />
              <button type="submit" disabled={looking} className="btn-primary px-5">
                <Search className="w-4 h-4" /> {looking ? "Searching…" : "Find"}
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-2">
              Demo IDs: Sara Ahmed <button type="button" className="font-mono text-indigo-600 hover:underline" onClick={() => { setNid("219850790001"); setResult(null); }}>2198 5079 0001</button>,
              Iman Al-Asadi <button type="button" className="font-mono text-indigo-600 hover:underline" onClick={() => { setNid("219960700067"); setResult(null); }}>2199 6070 0067</button>.
              Every lookup is recorded in the audit log.
            </p>
            {error && <div className="mt-3 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}
          </form>

          {result && (
            <div className="card space-y-5">
              <div className="flex items-start gap-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 font-bold text-lg shrink-0">
                  {result.patient.firstName[0]}{result.patient.lastName[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-semibold text-slate-900">{result.patient.firstName} {result.patient.lastName}</h2>
                    {result.hasAccess && <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-700">Known to this facility</span>}
                  </div>
                  <div className="text-sm text-slate-500 capitalize">
                    {result.patient.gender} · {result.patient.age} yrs · born {format(new Date(`${result.patient.dateOfBirth}T00:00`), "d MMM yyyy")}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5 font-mono">ID {result.patient.nationalId}</div>
                </div>
                <button onClick={reset} className="text-slate-400 hover:text-slate-600" aria-label="Clear"><X className="w-5 h-5" /></button>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg bg-slate-50 px-3 py-2"><dt className="text-xs text-slate-400">District</dt><dd className="text-slate-700">{result.patient.district || "—"}</dd></div>
                <div className="rounded-lg bg-slate-50 px-3 py-2"><dt className="text-xs text-slate-400">Phone on file</dt><dd className="text-slate-700 font-mono">{result.patient.phoneMasked || "—"}</dd></div>
                <div className="rounded-lg bg-slate-50 px-3 py-2 col-span-2"><dt className="text-xs text-slate-400">Family physician</dt>
                  <dd className="text-slate-700">{result.patient.familyDoctor ? `Dr. ${result.patient.familyDoctor}${result.patient.familyFacility ? ` · ${result.patient.familyFacility}` : ""}` : "Not registered"}</dd></div>
              </dl>

              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 flex gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                Check the photo and name on the national card match this person before checking in. The clinical record opens after check-in.
              </div>

              <div>
                <div className="text-sm font-medium text-slate-700 mb-2">Visit</div>
                <div className="space-y-2">
                  {result.bookings.map(b => (
                    <label key={b.id} className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition ${bookingId === b.id ? "border-indigo-500 bg-indigo-50" : "border-slate-200 hover:border-blue-300"}`}>
                      <input type="radio" name="visit" checked={bookingId === b.id} onChange={() => { setBookingId(b.id); setReason(b.reason); }} disabled={!!b.checkedInAt} />
                      <CalendarCheck className="w-4 h-4 text-indigo-600" />
                      <div className="flex-1 min-w-0 text-sm">
                        <div className="font-medium text-slate-800">Booked today {format(new Date(b.scheduledAt), "HH:mm")} · {b.doctor}</div>
                        <div className="text-xs text-slate-500 truncate">{b.specialization} · {b.reason}</div>
                      </div>
                      {b.checkedInAt && <span className="text-[11px] text-emerald-700">Arrived {format(new Date(b.checkedInAt), "HH:mm")}</span>}
                    </label>
                  ))}
                  <label className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition ${bookingId === "" ? "border-indigo-500 bg-indigo-50" : "border-slate-200 hover:border-blue-300"}`}>
                    <input type="radio" name="visit" checked={bookingId === ""} onChange={() => { setBookingId(""); setReason(""); }} />
                    <UserCheck className="w-4 h-4 text-indigo-600" />
                    <div className="text-sm">
                      <div className="font-medium text-slate-800">Walk-in visit now</div>
                      <div className="text-xs text-slate-500">{result.bookings.length ? "Not for the booking above" : "No booking at this facility today"}</div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="flex gap-2">
                <button type="button" onClick={() => setEncounter("outpatient")}
                  className={`flex-1 rounded-xl border p-3 text-sm flex items-center justify-center gap-2 transition ${encounter === "outpatient" ? "border-blue-600 bg-indigo-50 text-blue-800 font-medium" : "border-slate-200 text-slate-600"}`}>
                  <Stethoscope className="w-4 h-4" /> Outpatient
                </button>
                <button type="button" onClick={() => setEncounter("emergency")}
                  className={`flex-1 rounded-xl border p-3 text-sm flex items-center justify-center gap-2 transition ${encounter === "emergency" ? "border-rose-600 bg-rose-50 text-rose-800 font-medium" : "border-slate-200 text-slate-600"}`}>
                  <Siren className="w-4 h-4" /> Emergency
                </button>
              </div>

              {bookingId === "" && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="reason">Reason for visit</label>
                  <input id="reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500}
                    placeholder="Chief complaint, e.g. fever and cough for 3 days"
                    className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400" />
                  <label className="block text-sm font-medium text-slate-700 mb-1 mt-3" htmlFor="doctor">Assign to doctor</label>
                  <select id="doctor" value={doctorId} onChange={e => setDoctorId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400 bg-white">
                    <option value="">Choose a doctor…</option>
                    {[...doctors].sort((a, b) => (encounter === "emergency" ? Number(/emergency/i.test(b.specialization)) - Number(/emergency/i.test(a.specialization)) : 0)).map(d => (
                      <option key={d.id} value={d.id}>Dr. {d.first_name} {d.last_name} · {d.specialization} · {d.today} today</option>
                    ))}
                  </select>
                </div>
              )}

              <button onClick={checkIn} disabled={saving} className="btn-primary w-full justify-center py-3">
                <UserCheck className="w-4 h-4" /> {saving ? "Checking in…" : "Check in & open record"}
              </button>
            </div>
          )}
        </div>

        <div className="card h-fit">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="w-4 h-4 text-indigo-600" />
            <h2 className="font-semibold text-slate-900 text-sm">Checked in today</h2>
            <span className="ml-auto text-xs text-slate-400">{queue.length}</span>
          </div>
          {queue.length === 0 && <p className="text-sm text-slate-400">No check-ins yet today.</p>}
          <div className="space-y-1">
            {queue.map(q => (
              <Link key={q.id} href={`/hospital/patients/${q.patient_id}`}
                className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50 transition">
                <div className={`h-2 w-2 rounded-full shrink-0 ${q.encounter_type === "emergency" ? "bg-rose-500" : "bg-indigo-500"}`} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-slate-800 truncate">{q.first_name} {q.last_name} <span className="text-xs font-normal text-slate-400">· {q.age}y</span></div>
                  <div className="text-xs text-slate-500 truncate">{q.reason} · Dr. {q.doctor_last_name}</div>
                </div>
                <div className="text-xs text-slate-400 shrink-0">{format(new Date(q.checked_in_at), "HH:mm")}</div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
