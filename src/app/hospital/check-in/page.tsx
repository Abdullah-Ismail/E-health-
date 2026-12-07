"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import {
  Search, UserCheck, ShieldCheck, Siren, Stethoscope, CalendarCheck, Clock, ArrowRight, X, FolderOpen, FolderPlus,
  Printer, ChevronRight, ContactRound,
} from "lucide-react";
import { clinicLabel, suggestClinics } from "@/lib/departments";

interface Identity {
  id: string; firstName: string; lastName: string; gender: string; dateOfBirth: string; age: number;
  district: string | null; phoneMasked: string | null; familyDoctor: string | null; familyFacility: string | null;
  nationalId: string; nationalIdRevealed: boolean; mrn: string | null; accountStatus?: "active" | "deactivated" | "closed";
}
interface Booking { id: string; scheduledAt: string; status: string; reason: string; checkedInAt: string | null; doctor: string; specialization: string }
interface Selected { patient: Identity; hasAccess: boolean; bookings: Booking[] }
interface QueueRow {
  id: string; patient_id: string; checked_in_at: string; encounter_type: string; reason: string; status: string;
  queue_number: number | null; triage_level: string | null; mrn: string | null;
  first_name: string; last_name: string; age: number; doctor_last_name: string; specialization: string;
}
interface DoctorOpt { id: string; first_name: string; last_name: string; specialization: string; today: number; is_active: boolean }
interface Ticket {
  id: string; patient_id: string; checked_in_at: string; reason: string; encounter_type: string; queue_number: number | null; triage_level: string | null;
  first_name: string; last_name: string; gender: string; age: number; national_id: string; mrn: string | null;
  facility_name: string; facility_name_ar: string | null; specialization: string; doctor_first_name: string; doctor_last_name: string;
}

const TRIAGE = [
  { id: "red", label: "Red", desc: "Immediate: life-threatening", cls: "border-red-600 bg-red-50 text-red-800", dot: "bg-red-600" },
  { id: "yellow", label: "Yellow", desc: "Urgent: needs care soon", cls: "border-amber-500 bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  { id: "green", label: "Green", desc: "Non-urgent: can wait", cls: "border-emerald-600 bg-emerald-50 text-emerald-800", dot: "bg-emerald-600" },
] as const;
const isER = (spec: string) => /emergency/i.test(spec);
const groupId = (d: string) => d.replace(/(\d{4})(?=\d)/g, "$1 ");
const input = "w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400 bg-white";

export default function HospitalCheckInPage() {
  const searchRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [matches, setMatches] = useState<Identity[] | null>(null);
  const [searchKind, setSearchKind] = useState<string>("");
  const [sel, setSel] = useState<Selected | null>(null);

  // Registration form
  const [verifyNid, setVerifyNid] = useState("");
  const [verifyMrn, setVerifyMrn] = useState("");
  const [bookingId, setBookingId] = useState("");
  const [encounter, setEncounter] = useState<"outpatient" | "emergency">("outpatient");
  const [triage, setTriage] = useState<"" | "red" | "yellow" | "green">("");
  const [department, setDepartment] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [ticket, setTicket] = useState<(Ticket & { newFile: boolean; mode: string }) | null>(null);

  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [facilityName, setFacilityName] = useState<string | null>(null);
  const [doctors, setDoctors] = useState<DoctorOpt[]>([]);

  const loadQueue = useCallback(async () => {
    const d = await fetch("/api/hospital/check-in").then(r => r.json()).catch(() => null);
    if (d?.success) { setQueue(d.data.items); setFacilityName(d.data.facility?.name ?? null); }
  }, []);
  const loadDoctors = useCallback(() => {
    fetch("/api/hospital/doctors").then(r => r.json())
      .then(d => { if (d.success) setDoctors(d.data.filter((x: DoctorOpt) => x.is_active)); }).catch(() => {});
  }, []);
  useEffect(() => { loadQueue(); loadDoctors(); searchRef.current?.focus(); }, [loadQueue, loadDoctors]);

  const departments = useMemo(() => Array.from(new Set(doctors.filter(d => !isER(d.specialization)).map(d => d.specialization))).sort(), [doctors]);
  const pool = useMemo(() => doctors
    .filter(d => encounter === "emergency" ? isER(d.specialization) || !doctors.some(x => isER(x.specialization)) : d.specialization === department)
    .sort((a, b) => a.today - b.today), [doctors, encounter, department]);
  // Default to the least busy doctor in the chosen department (or the ER)
  useEffect(() => { setDoctorId(pool[0]?.id ?? ""); }, [pool]);
  // What the patient asks for ("my eye hurts", "ENT") suggests the clinic
  const suggestions = useMemo(() => encounter === "outpatient" ? suggestClinics(reason, departments) : [], [reason, departments, encounter]);
  const [clinicTouched, setClinicTouched] = useState(false);
  useEffect(() => { if (!clinicTouched && suggestions[0]) setDepartment(suggestions[0]); }, [suggestions, clinicTouched]);

  function resetForm() {
    setVerifyNid(""); setVerifyMrn(""); setBookingId(""); setEncounter("outpatient"); setTriage("");
    setDepartment(""); setReason(""); setError(""); setClinicTouched(false);
  }

  function choose(s: Selected, kind: string, typed: string) {
    setSel(s); resetForm();
    if (kind === "national_id") setVerifyNid(typed.replace(/\D/g, ""));
    if (kind === "mrn" && s.patient.mrn) setVerifyMrn(s.patient.mrn);
    const open = s.bookings.find(b => !b.checkedInAt);
    setBookingId(open?.id ?? "");
    setReason(open?.reason ?? "");
  }

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    setError(""); setMatches(null); setSel(null); setTicket(null);
    if (!q.trim()) { setError("Type a national ID, a file number or a name"); return; }
    setSearching(true);
    const d = await fetch("/api/hospital/check-in/lookup", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q }),
    }).then(r => r.json()).catch(() => ({ success: false, error: "Network error" }));
    setSearching(false);
    if (!d.success) { setError(d.fields?.q || d.error || "Search failed"); return; }
    setSearchKind(d.data.kind);
    if (d.data.patient) { choose(d.data, d.data.kind, q); return; }
    setMatches(d.data.matches);
  }

  async function pick(p: Identity) {
    setError("");
    const d = await fetch("/api/hospital/check-in/lookup", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ patientId: p.id }),
    }).then(r => r.json()).catch(() => ({ success: false, error: "Network error" }));
    if (!d.success) { setError(d.error || "Could not open"); return; }
    setMatches(null);
    choose(d.data, searchKind, q);
  }

  async function checkIn() {
    if (!sel) return;
    setError("");
    const nid = verifyNid.replace(/\D/g, "");
    if (nid.length !== 12 && !verifyMrn.trim()) { setError("Confirm identity: type the 12-digit national ID from the card, or the hospital file number"); return; }
    if (!bookingId && !reason.trim()) { setError("Enter the reason for the visit (chief complaint)"); return; }
    if (encounter === "emergency" && !triage) { setError("Choose a triage colour"); return; }
    if (!bookingId && !doctorId) { setError(encounter === "emergency" ? "Choose the ER doctor" : "Choose the clinic and doctor"); return; }
    setSaving(true);
    const d = await fetch("/api/hospital/check-in", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patientId: sel.patient.id,
        nationalId: nid.length === 12 ? nid : undefined,
        mrn: nid.length === 12 ? undefined : verifyMrn.trim(),
        encounterType: encounter, triageLevel: encounter === "emergency" ? triage : undefined,
        reason: reason.trim() || "Booked visit", appointmentId: bookingId || undefined,
        doctorId: bookingId ? undefined : doctorId,
      }),
    }).then(r => r.json()).catch(() => ({ success: false, error: "Network error" }));
    if (!d.success) { setSaving(false); setError(d.fields ? Object.values(d.fields).join(" · ") : d.error || "Check-in failed"); return; }
    const t = await fetch(`/api/hospital/visits/${d.data.visitId}/ticket`).then(r => r.json()).catch(() => null);
    setSaving(false);
    if (t?.success) setTicket({ ...t.data, newFile: d.data.newFile, mode: d.data.mode });
    loadQueue(); loadDoctors();
  }

  function nextPatient() { setSel(null); setMatches(null); setTicket(null); setQ(""); resetForm(); searchRef.current?.focus(); }

  const p = sel?.patient;

  return (
    <div className="p-8 max-w-6xl">
      <div className="mb-6 print:hidden">
        <h1 className="text-2xl font-bold text-slate-900">Registration desk</h1>
        <p className="text-slate-500 text-sm mt-1">
          Find the patient, check their card, open or confirm their hospital file, and send them to a clinic or the emergency department
          {facilityName ? <> at <span className="font-medium text-slate-700">{facilityName}</span></> : ""}. Checking in opens their national record to this hospital.
        </p>
        <ol className="flex flex-wrap gap-2 mt-3 text-xs">
          {["Find patient", "Check ID card", "Hospital file", "Clinic or ER + triage", "Print ticket"].map((s, i) => (
            <li key={s} className="flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 text-slate-600">
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-semibold text-white">{i + 1}</span>{s}
            </li>
          ))}
        </ol>
      </div>

      {ticket ? (
        <TicketView t={ticket} onNext={nextPatient} />
      ) : (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <form onSubmit={search} className="card">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-2" htmlFor="q">
              <Search className="w-4 h-4 text-indigo-600" /> Find patient
            </label>
            <div className="flex gap-2">
              <input id="q" ref={searchRef} autoComplete="off" value={q} onChange={e => setQ(e.target.value)}
                placeholder="National ID, file number, or first + family name"
                className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-base outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400" />
              <button type="submit" disabled={searching} className="btn-primary bg-indigo-600 hover:bg-indigo-700 focus:ring-indigo-400 px-5">
                <Search className="w-4 h-4" /> {searching ? "Searching…" : "Find"}
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-2">
              Try: <button type="button" className="font-mono text-indigo-600 hover:underline" onClick={() => setQ("2198 5079 0001")}>2198 5079 0001</button> (Sara, national ID) ·{" "}
              <button type="button" className="text-indigo-600 hover:underline" onClick={() => setQ("Iman Asadi")}>Iman Asadi</button> (name, first visit here) ·{" "}
              a file number like <span className="font-mono">6</span>. Every search is recorded in the audit log.
            </p>
            {error && <div className="mt-3 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}
          </form>

          {matches && (
            <div className="card p-3">
              <div className="px-2 pb-2 text-xs text-slate-500">{matches.length === 0 ? "No patient found." : `${matches.length} match${matches.length !== 1 ? "es" : ""}. Compare age, district and the last digits of the ID with the card.`}</div>
              {matches.map(m => (
                <button key={m.id} onClick={() => pick(m)} className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-indigo-50 transition">
                  <div className="h-9 w-9 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center justify-center">{m.firstName[0]}{m.lastName[0]}</div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-900">{m.firstName} {m.lastName}</div>
                    <div className="text-xs text-slate-500 capitalize">{m.gender} · {m.age} yrs · {m.district || "—"} · ID <span className="font-mono">{m.nationalId}</span></div>
                  </div>
                  {m.mrn ? <span className="text-[11px] rounded-full bg-indigo-50 text-indigo-700 px-2 py-0.5 font-mono">{m.mrn}</span>
                    : <span className="text-[11px] text-slate-400">no file here</span>}
                  <ChevronRight className="w-4 h-4 text-slate-300" />
                </button>
              ))}
            </div>
          )}

          {sel && p && (
            <div className="card space-y-5">
              <div className="flex items-start gap-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 font-bold text-lg shrink-0">
                  {p.firstName[0]}{p.lastName[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="text-lg font-semibold text-slate-900">{p.firstName} {p.lastName}</h2>
                  <div className="text-sm text-slate-500 capitalize">
                    {p.gender} · {p.age} yrs · born {format(new Date(`${p.dateOfBirth}T00:00`), "d MMM yyyy")} · {p.district || "—"}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">National ID <span className="font-mono">{p.nationalId}</span> · phone {p.phoneMasked || "—"}</div>
                  <div className="text-xs text-slate-400">Family physician: {p.familyDoctor ? `Dr. ${p.familyDoctor}${p.familyFacility ? ` · ${p.familyFacility}` : ""}` : "not registered"}</div>
                </div>
                <button onClick={nextPatient} className="text-slate-400 hover:text-slate-600" aria-label="Clear"><X className="w-5 h-5" /></button>
              </div>

              {p.accountStatus && p.accountStatus !== "active" && (
                <ReopenAccount patientId={p.id} status={p.accountStatus} cardNumber={verifyNid}
                  onDone={() => setSel((x) => x && { ...x, patient: { ...x.patient, accountStatus: "active" } })} />
              )}

              {/* Step 2: identity */}
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium text-amber-900"><ShieldCheck className="w-4 h-4" /> Check the card</div>
                <p className="text-xs text-amber-800">Match the photo and name on the national card to the person at the desk, then type the card number{p.mrn ? " (or their hospital file number)" : ""}.</p>
                <div className="grid sm:grid-cols-2 gap-2">
                  <input inputMode="numeric" placeholder="National ID from the card" value={groupId(verifyNid)}
                    onChange={e => setVerifyNid(e.target.value.replace(/\D/g, "").slice(0, 12))}
                    className={input + " font-mono tracking-wider"} />
                  {p.mrn && <input placeholder="or hospital file number" value={verifyMrn} onChange={e => setVerifyMrn(e.target.value)} className={input + " font-mono"} />}
                </div>
              </div>

              {/* Step 3: hospital file */}
              <div className={`rounded-xl border p-3 flex items-center gap-3 text-sm ${p.mrn ? "border-indigo-200 bg-indigo-50 text-indigo-900" : "border-sky-200 bg-sky-50 text-sky-900"}`}>
                {p.mrn ? <FolderOpen className="w-5 h-5" /> : <FolderPlus className="w-5 h-5" />}
                {p.mrn
                  ? <div>Hospital file <span className="font-mono font-semibold">{p.mrn}</span>{sel.hasAccess ? " · known to this hospital" : ""}</div>
                  : <div><span className="font-medium">First visit here.</span> A new hospital file number will be opened at check-in. Their history from other facilities comes with them through the national record.</div>}
              </div>

              {/* Step 4: where to */}
              {sel.bookings.length > 0 && (
                <div className="space-y-2">
                  <div className="text-sm font-medium text-slate-700">Booked today</div>
                  {sel.bookings.map(b => (
                    <label key={b.id} className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition ${bookingId === b.id ? "border-indigo-500 bg-indigo-50" : "border-slate-200 hover:border-indigo-300"}`}>
                      <input type="radio" name="visit" checked={bookingId === b.id} onChange={() => { setBookingId(b.id); setReason(b.reason); }} disabled={!!b.checkedInAt} />
                      <CalendarCheck className="w-4 h-4 text-indigo-600" />
                      <div className="flex-1 min-w-0 text-sm">
                        <div className="font-medium text-slate-800">{format(new Date(b.scheduledAt), "HH:mm")} · {b.doctor}</div>
                        <div className="text-xs text-slate-500 truncate">{b.specialization} · {b.reason}</div>
                      </div>
                      {b.checkedInAt && <span className="text-[11px] text-emerald-700">Arrived {format(new Date(b.checkedInAt), "HH:mm")}</span>}
                    </label>
                  ))}
                  <label className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition ${bookingId === "" ? "border-indigo-500 bg-indigo-50" : "border-slate-200 hover:border-indigo-300"}`}>
                    <input type="radio" name="visit" checked={bookingId === ""} onChange={() => { setBookingId(""); setReason(""); }} />
                    <UserCheck className="w-4 h-4 text-indigo-600" />
                    <div className="text-sm font-medium text-slate-800">New walk-in visit instead</div>
                  </label>
                </div>
              )}

              <div className="flex gap-2">
                <button type="button" onClick={() => setEncounter("outpatient")}
                  className={`flex-1 rounded-xl border p-3 text-sm flex items-center justify-center gap-2 transition ${encounter === "outpatient" ? "border-indigo-600 bg-indigo-50 text-indigo-800 font-medium" : "border-slate-200 text-slate-600"}`}>
                  <Stethoscope className="w-4 h-4" /> Outpatient clinic
                </button>
                <button type="button" onClick={() => setEncounter("emergency")}
                  className={`flex-1 rounded-xl border p-3 text-sm flex items-center justify-center gap-2 transition ${encounter === "emergency" ? "border-rose-600 bg-rose-50 text-rose-800 font-medium" : "border-slate-200 text-slate-600"}`}>
                  <Siren className="w-4 h-4" /> Emergency
                </button>
              </div>

              {encounter === "emergency" && (
                <div>
                  <div className="text-sm font-medium text-slate-700 mb-2">Triage</div>
                  <div className="grid grid-cols-3 gap-2">
                    {TRIAGE.map(t => (
                      <button key={t.id} type="button" onClick={() => setTriage(t.id)}
                        className={`rounded-xl border p-2.5 text-start transition ${triage === t.id ? t.cls + " ring-1" : "border-slate-200 hover:border-slate-300"}`}>
                        <div className="flex items-center gap-1.5 text-sm font-medium"><span className={`h-2.5 w-2.5 rounded-full ${t.dot}`} />{t.label}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{t.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {bookingId === "" && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="reason">
                      {encounter === "outpatient" ? "What does the patient need?" : "Chief complaint"}
                    </label>
                    <input id="reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500}
                      placeholder={encounter === "outpatient" ? "In their words, e.g. \"eye doctor\", \"ear pain for a week\", \"sugar check\"" : "e.g. chest pain since one hour"} className={input} />
                    {encounter === "outpatient" && reason.trim().length > 2 && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-2 text-xs">
                        {suggestions.length > 0 ? <>
                          <span className="text-slate-400">Suggested:</span>
                          {suggestions.map(sp => (
                            <button key={sp} type="button" onClick={() => { setDepartment(sp); setClinicTouched(true); }}
                              className={`rounded-full border px-2.5 py-1 transition ${department === sp ? "border-indigo-600 bg-indigo-600 text-white" : "border-indigo-200 text-indigo-700 hover:bg-indigo-50"}`}>
                              {clinicLabel(sp)}
                            </button>
                          ))}
                        </> : <span className="text-slate-400">No clinic matched. Pick one below.</span>}
                      </div>
                    )}
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {encounter === "outpatient" && (
                      <label className="text-sm font-medium text-slate-700">Clinic
                        <select value={department} onChange={e => { setDepartment(e.target.value); setClinicTouched(true); }} className={input + " mt-1"}>
                          <option value="">Choose a clinic…</option>
                          {departments.map(d => <option key={d} value={d}>{clinicLabel(d)}</option>)}
                        </select>
                      </label>
                    )}
                    <label className={`text-sm font-medium text-slate-700 ${encounter === "emergency" ? "sm:col-span-2" : ""}`}>Doctor
                      <select value={doctorId} onChange={e => setDoctorId(e.target.value)} className={input + " mt-1"} disabled={pool.length === 0}>
                        {pool.length === 0 && <option value="">{encounter === "outpatient" ? "Choose a clinic first" : "No ER doctor on staff"}</option>}
                        {pool.map(d => <option key={d.id} value={d.id}>Dr. {d.first_name} {d.last_name} · {d.today} patient{d.today !== 1 ? "s" : ""} today</option>)}
                      </select>
                    </label>
                  </div>
                </div>
              )}

              <button onClick={checkIn} disabled={saving} className="btn-primary bg-indigo-600 hover:bg-indigo-700 focus:ring-indigo-400 w-full justify-center py-3">
                <UserCheck className="w-4 h-4" /> {saving ? "Registering…" : p.mrn ? "Check in & print ticket" : "Open file, check in & print ticket"}
              </button>
            </div>
          )}
        </div>

        <div className="card h-fit print:hidden">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="w-4 h-4 text-indigo-600" />
            <h2 className="font-semibold text-slate-900 text-sm">Registered today</h2>
            <span className="ms-auto text-xs text-slate-400">{queue.length}</span>
          </div>
          {queue.length === 0 && <p className="text-sm text-slate-400">No one yet today.</p>}
          <div className="space-y-1">
            {queue.map(r => (
              <Link key={r.id} href={`/hospital/patients/${r.patient_id}`} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50 transition">
                <div className={`h-7 min-w-7 px-1 rounded-md text-xs font-bold flex items-center justify-center ${
                  r.triage_level === "red" ? "bg-red-600 text-white" : r.triage_level === "yellow" ? "bg-amber-400 text-amber-950" :
                  r.triage_level === "green" ? "bg-emerald-600 text-white" : "bg-indigo-100 text-indigo-700"}`}>{r.queue_number ?? "–"}</div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-slate-800 truncate">{r.first_name} {r.last_name} <span className="text-xs font-normal text-slate-400">· {r.age}y</span></div>
                  <div className="text-xs text-slate-500 truncate">{r.encounter_type === "emergency" ? "ER" : r.specialization} · Dr. {r.doctor_last_name}{r.mrn ? ` · ${r.mrn}` : ""}</div>
                </div>
                <div className="text-xs text-slate-400 shrink-0">{format(new Date(r.checked_in_at), "HH:mm")}</div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              </Link>
            ))}
          </div>
        </div>
      </div>
      )}
    </div>
  );
}

function TicketView({ t, onNext }: { t: Ticket & { newFile: boolean; mode: string }; onNext: () => void }) {
  const tri = TRIAGE.find(x => x.id === t.triage_level);
  return (
    <div className="space-y-4 max-w-md">
      <div className="print:hidden rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
        {t.mode === "already" ? "Already checked in today. Here is their ticket again." :
          <>Checked in.{t.newFile && <> New hospital file <span className="font-mono font-semibold">{t.mrn}</span> opened.</>} The doctor and the patient have been notified.</>}
      </div>
      <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 font-sans print:border-solid print:border-black">
        <div className="text-center border-b border-slate-200 pb-3">
          <div className="text-sm font-semibold text-slate-900">{t.facility_name}</div>
          {t.facility_name_ar && <div className="text-sm text-slate-600" dir="rtl">{t.facility_name_ar}</div>}
          <div className="text-[11px] uppercase tracking-widest text-slate-400 mt-1">{t.encounter_type === "emergency" ? "Emergency department" : "Outpatient visit ticket"}</div>
        </div>
        <div className="flex items-center justify-between py-4">
          <div>
            <div className="text-[11px] uppercase text-slate-400">Queue no.</div>
            <div className="text-5xl font-bold text-slate-900 leading-none">{t.queue_number ?? "–"}</div>
          </div>
          {tri && (
            <div className={`rounded-xl border-2 px-3 py-2 text-center ${tri.cls}`}>
              <div className="text-[11px] uppercase">Triage</div>
              <div className="text-lg font-bold">{tri.label}</div>
            </div>
          )}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-slate-400">Patient</dt><dd className="font-medium text-slate-900">{t.first_name} {t.last_name} <span className="text-slate-500 font-normal capitalize">· {t.gender}, {t.age}</span></dd>
          <dt className="text-slate-400">File no.</dt><dd className="font-mono font-semibold">{t.mrn}</dd>
          <dt className="text-slate-400">National ID</dt><dd className="font-mono">•••• •••• {t.national_id.slice(-4)}</dd>
          <dt className="text-slate-400">{t.encounter_type === "emergency" ? "Department" : "Clinic"}</dt><dd>{t.encounter_type === "emergency" ? "Emergency" : t.specialization}</dd>
          <dt className="text-slate-400">Doctor</dt><dd>Dr. {t.doctor_first_name} {t.doctor_last_name}</dd>
          <dt className="text-slate-400">Reason</dt><dd className="text-slate-700">{t.reason}</dd>
          <dt className="text-slate-400">Registered</dt><dd>{format(new Date(t.checked_in_at), "d MMM yyyy, HH:mm")}</dd>
        </dl>
        <p className="text-[11px] text-slate-400 mt-4 border-t border-slate-200 pt-3">
          Keep this ticket and your national card. Your results from this visit are saved to your national e-health record.
        </p>
      </div>
      <div className="flex gap-2 print:hidden">
        <button onClick={() => window.print()} className="btn-secondary"><Printer className="w-4 h-4" /> Print</button>
        <Link href={`/hospital/patients/${t.patient_id}`} className="btn-secondary">Open record</Link>
        <button onClick={onNext} className="btn-primary bg-indigo-600 hover:bg-indigo-700 focus:ring-indigo-400"><ContactRound className="w-4 h-4" /> Next patient</button>
      </div>
    </div>
  );
}

/** Shown at the desk when the patient closed or deactivated their account: reopen it after the card check. */
function ReopenAccount({ patientId, status, cardNumber, onDone }: { patientId: string; status: "deactivated" | "closed"; cardNumber: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function reopen() {
    setBusy(true); setMsg("");
    const d = await fetch("/api/hospital/reopen-account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ patientId, nationalId: cardNumber }) }).then((r) => r.json());
    setBusy(false);
    if (d.success) { setMsg(d.message); onDone(); } else setMsg(d.fields?.nationalId ? "Type the card number below first; it must match." : d.error);
  }
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
      <div className="font-medium">This patient {status === "closed" ? "closed" : "deactivated"} their eHealth account.</div>
      <p className="mt-1 text-xs text-red-800">If they ask to open it again, check their national ID card, type its number in the box below, then reopen.</p>
      <button className="mt-2 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50" onClick={reopen} disabled={busy || cardNumber.length !== 12}>
        {busy ? "Reopening…" : "Reopen account"}
      </button>
      {msg && <p className="mt-2 text-xs">{msg}</p>}
    </div>
  );
}
