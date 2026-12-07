"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Calendar, Video, MapPin, Clock, Plus, X, Star, ChevronRight, Check, Hospital, Building2, Stethoscope, Home, Siren } from "lucide-react";
import { format } from "date-fns";
import { FACILITY_COLORS, FACILITY_TYPE_LABEL } from "@/components/town-shared";
import type { PickerFacility } from "@/components/FacilityPickerMap";
import VisitNote from "@/components/VisitNote";
import PersonalAppointments from "@/components/PersonalAppointments";

const FacilityPickerMap = dynamic(() => import("@/components/FacilityPickerMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full rounded-xl bg-slate-100 animate-pulse" />,
});

interface ApptRow {
  id: string; type: string; status: string; scheduled_at: string; duration_mins: number;
  reason: string; doctor_id: string; doctor_first_name: string; doctor_last_name: string;
  specialization: string; hospital: string | null; review_count: number;
  facility_name: string | null; facility_type: string | null; patient_note?: string | null;
}
interface DoctorRow {
  id: string; first_name: string; last_name: string; specialization: string; hospital: string | null;
  rating: string; fee: string; telemedicine: boolean; in_person: boolean; next_available_slot: string | null;
  review_count: number;
}
interface DaySlots { date: string; slots: { time: string; iso: string }[] }
interface FacilityRow extends PickerFacility {
  address: string | null; phone: string | null; beds: number | null; is_family_facility: boolean;
  departments: { specialization: string; doctors: number }[];
}
interface Home { district: string; lat: number; lng: number }

const TYPE_FILTERS: { key: string; label: string }[] = [
  { key: "all", label: "All" },
  { key: "hospital", label: "Hospitals" },
  { key: "primary_care", label: "Primary care centers" },
  { key: "clinic", label: "Clinics" },
];
const FacilityIcon = ({ type, className }: { type: string; className?: string }) =>
  type === "hospital" ? <Hospital className={className} /> : <Building2 className={className} />;

const badge = (s: string) => ({
  confirmed: "bg-green-100 text-green-800",
  pending: "bg-amber-100 text-amber-800",
  completed: "bg-slate-100 text-slate-600",
  cancelled: "bg-red-100 text-red-700",
}[s] || "bg-slate-100 text-slate-600");

const BOOK_STEPS = ["Facility", "Department", "Doctor", "Time", "Details", "Confirm"];

export default function AppointmentsPage() {
  const [appointments, setAppointments] = useState<ApptRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");
  const [now, setNow] = useState(() => Date.now());

  // booking wizard state
  const [showBook, setShowBook] = useState(false);
  const [step, setStep] = useState(0);
  const [facilities, setFacilities] = useState<FacilityRow[]>([]);
  const [home, setHome] = useState<Home | null>(null);
  const [typeFilter, setTypeFilter] = useState("all");
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [facility, setFacility] = useState<FacilityRow | null>(null);
  const [facilityDoctors, setFacilityDoctors] = useState<DoctorRow[]>([]);
  const [spec, setSpec] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const [doctor, setDoctor] = useState<DoctorRow | null>(null);
  const [days, setDays] = useState<DaySlots[]>([]);
  const [slot, setSlot] = useState<{ date: string; time: string; iso: string } | null>(null);
  const [visitType, setVisitType] = useState<"in-person" | "telemedicine">("in-person");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [wizardError, setWizardError] = useState("");

  // review modal
  const [reviewFor, setReviewFor] = useState<ApptRow | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  const showToast = (m: string) => { setToast(m); setTimeout(() => setToast(""), 4000); };

  const load = useCallback(async () => {
    const res = await fetch("/api/appointments");
    const data = await res.json();
    if (data.success) setAppointments(data.data);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000); // refresh "Join call" window
    return () => clearInterval(t);
  }, []);

  const upcoming = useMemo(() => appointments
    .filter(a => new Date(a.scheduled_at).getTime() > now && a.status !== "cancelled" && a.status !== "completed")
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)), [appointments, now]);
  const past = useMemo(() => appointments
    .filter(a => new Date(a.scheduled_at).getTime() <= now || a.status === "cancelled" || a.status === "completed"), [appointments, now]);

  const canJoin = (a: ApptRow) =>
    a.type === "telemedicine" && a.status === "confirmed" &&
    new Date(a.scheduled_at).getTime() - now <= 15 * 60 * 1000 &&
    now - new Date(a.scheduled_at).getTime() <= a.duration_mins * 60 * 1000;

  const canCancel = (a: ApptRow) =>
    ["pending", "confirmed"].includes(a.status) &&
    new Date(a.scheduled_at).getTime() - now > 2 * 60 * 60 * 1000;

  // ── booking wizard actions ──────────────────────────────────────────────────
  async function openWizard() {
    setShowBook(true); setStep(0); setSpec(""); setFacility(null); setDoctor(null); setSlot(null); setReason("");
    setWizardError(""); setTypeFilter("all"); setHighlighted(null);
    const res = await fetch("/api/facilities");
    const data = await res.json();
    if (data.success) { setFacilities(data.data.facilities); setHome(data.data.home); }
    else setWizardError(data.error || "Could not load facilities");
  }

  async function chooseFacility(id: string) {
    const f = facilities.find(x => x.id === id);
    if (!f) return;
    setFacility(f); setSpec(""); setDoctor(null); setSlot(null); setWizardError("");
    const res = await fetch(`/api/facilities/${f.id}`);
    const data = await res.json();
    if (data.success) { setFacilityDoctors(data.data.doctors); setStep(1); }
    else setWizardError(data.error || "Could not load this facility");
  }

  function chooseSpec(s: string) { setSpec(s); setWizardError(""); setStep(2); }

  function highlightFromMap(id: string) {
    setHighlighted(id);
    listRef.current?.querySelector(`[data-fid="${id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  const visibleFacilities = useMemo(
    () => facilities.filter(f => typeFilter === "all" || f.type === typeFilter), [facilities, typeFilter]);
  const doctors = useMemo(() => facilityDoctors.filter(d => d.specialization === spec), [facilityDoctors, spec]);

  async function chooseDoctor(d: DoctorRow) {
    setDoctor(d); setWizardError("");
    setVisitType(d.in_person ? "in-person" : "telemedicine");
    const res = await fetch(`/api/doctors/${d.id}/slots`);
    const data = await res.json();
    if (data.success) { setDays(data.data); setStep(3); }
  }

  async function confirmBooking() {
    if (!doctor || !slot) return;
    setBusy(true); setWizardError("");
    const res = await fetch("/api/appointments", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ doctorId: doctor.id, type: visitType, scheduledAt: slot.iso, reason }),
    });
    const data = await res.json();
    setBusy(false);
    if (data.success) {
      setShowBook(false);
      showToast("Appointment booked — you'll get an SMS confirmation");
      load();
    } else setWizardError(data.error || "Booking failed");
  }

  async function cancelAppt(a: ApptRow) {
    if (!confirm(`Cancel your appointment with Dr. ${a.doctor_first_name} ${a.doctor_last_name}?`)) return;
    const res = await fetch(`/api/appointments/${a.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    });
    const data = await res.json();
    if (data.success) { showToast("Appointment cancelled"); load(); }
    else showToast(data.error || "Could not cancel");
  }

  async function submitReview() {
    if (!reviewFor) return;
    setBusy(true);
    const res = await fetch(`/api/doctors/${reviewFor.doctor_id}/reviews`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appointmentId: reviewFor.id, rating, comment: comment || undefined }),
    });
    const data = await res.json();
    setBusy(false);
    if (data.success) { setReviewFor(null); setComment(""); setRating(5); showToast("Thank you for your review!"); load(); }
    else showToast(data.error || "Review failed");
  }

  function ApptCard({ a, isPast }: { a: ApptRow; isPast: boolean }) {
    return (
      <div className="card flex items-center gap-5">
        <div className={`rounded-xl p-3 ${a.type === "telemedicine" ? "bg-blue-50" : "bg-health-50"}`}>
          {a.type === "telemedicine" ? <Video className="w-5 h-5 text-blue-600" /> : <MapPin className="w-5 h-5 text-health-600" />}
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-slate-900">Dr. {a.doctor_first_name} {a.doctor_last_name}</div>
          <div className="text-sm text-slate-500">{a.specialization}</div>
          <div className="flex items-center gap-3 mt-1 text-xs text-slate-400 flex-wrap">
            <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{format(new Date(a.scheduled_at), "EEE d MMM yyyy")}</span>
            <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{format(new Date(a.scheduled_at), "HH:mm")}</span>
            <span>{a.type === "telemedicine" ? "Video call" : a.facility_name || a.hospital || "In person"}</span>
          </div>
          {!isPast && a.status !== "cancelled" && <VisitNote appointmentId={a.id} initial={a.patient_note ?? null} />}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badge(a.status)}`}>{a.status}</span>
          {canJoin(a) && (
            <Link href={`/dashboard/video?appointmentId=${a.id}`} className="btn-primary text-xs px-3 py-1.5">Join call</Link>
          )}
          {!isPast && canCancel(a) && (
            <button onClick={() => cancelAppt(a)} className="btn-secondary text-xs px-3 py-1.5 text-red-600 hover:bg-red-50">Cancel</button>
          )}
          {isPast && a.status === "completed" && a.review_count === 0 && (
            <button onClick={() => setReviewFor(a)} className="btn-secondary text-xs px-3 py-1.5">
              <Star className="w-3.5 h-3.5" /> Review
            </button>
          )}
        </div>
      </div>
    );
  }

  if (loading) return <div className="p-8 text-slate-500 text-sm">Loading appointments…</div>;

  return (
    <div className="p-8">
      {toast && <div className="fixed top-4 end-4 z-[60] rounded-xl bg-slate-900 text-white text-sm px-4 py-3 shadow-lg">{toast}</div>}

      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Appointments</h1>
          <p className="text-slate-500 text-sm mt-1">Manage your visits and consultations</p>
        </div>
        <button onClick={openWizard} className="btn-primary">
          <Plus className="w-4 h-4" /> Book appointment
        </button>
      </div>

      <h2 className="font-semibold text-slate-700 mb-3">Upcoming</h2>
      <div className="space-y-3 mb-8">
        {upcoming.length === 0 && <p className="text-sm text-slate-500">No upcoming appointments. Book one to get started.</p>}
        {upcoming.map(a => <ApptCard key={a.id} a={a} isPast={false} />)}
      </div>

      <PersonalAppointments />

      <h2 className="font-semibold text-slate-700 mb-3">Past</h2>
      <div className="space-y-3">
        {past.length === 0 && <p className="text-sm text-slate-500">No past appointments.</p>}
        {past.map(a => <ApptCard key={a.id} a={a} isPast />)}
      </div>

      {/* ── Booking wizard ── */}
      {showBook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className={`card w-full max-h-[90vh] overflow-y-auto ${step === 0 ? "max-w-5xl" : "max-w-2xl"}`}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-slate-900">Book an appointment</h3>
              <button onClick={() => setShowBook(false)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>

            {/* Step indicator */}
            <div className="flex items-center gap-1 mb-6">
              {BOOK_STEPS.map((label, i) => (
                <div key={label} className="flex items-center gap-1 flex-1">
                  <div className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold shrink-0 ${
                    i < step ? "bg-health-600 text-white" : i === step ? "bg-health-100 text-health-800 ring-2 ring-health-400" : "bg-slate-100 text-slate-400"}`}>
                    {i < step ? <Check className="w-3 h-3" /> : i + 1}
                  </div>
                  <span className={`text-[10px] hidden sm:block ${i === step ? "text-slate-900 font-medium" : "text-slate-400"}`}>{label}</span>
                  {i < BOOK_STEPS.length - 1 && <div className={`h-px flex-1 ${i < step ? "bg-health-400" : "bg-slate-200"}`} />}
                </div>
              ))}
            </div>

            {wizardError && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{wizardError}</div>}

            {step === 0 && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <p className="text-sm text-slate-600">
                    Where would you like to be seen?{home && <> Sorted by distance from <span className="font-medium text-slate-800">{home.district}</span>.</>}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {TYPE_FILTERS.map(t => (
                      <button key={t.key} onClick={() => setTypeFilter(t.key)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition ${typeFilter === t.key
                          ? "border-health-600 bg-health-600 text-white" : "border-slate-200 text-slate-600 hover:border-health-400"}`}>
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
                  <div ref={listRef} className="space-y-2 md:max-h-[460px] md:overflow-y-auto pe-1 order-2 md:order-1">
                    {facilities.length === 0 && !wizardError && <p className="text-sm text-slate-400">Loading facilities…</p>}
                    {facilities.length > 0 && visibleFacilities.length === 0 && <p className="text-sm text-slate-400">No facilities of this type in your area.</p>}
                    {visibleFacilities.map(f => {
                      const color = FACILITY_COLORS[f.type] || "#475569";
                      const on = highlighted === f.id;
                      return (
                        <button key={f.id} data-fid={f.id} onClick={() => chooseFacility(f.id)}
                          onMouseEnter={() => setHighlighted(f.id)}
                          className={`w-full rounded-xl border p-3 text-start transition flex gap-3 ${on ? "border-health-400 bg-health-50" : "border-slate-200 hover:border-health-400 hover:bg-health-50"}`}>
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg shrink-0" style={{ backgroundColor: `${color}1a`, color }}>
                            <FacilityIcon type={f.type} className="w-5 h-5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-slate-900 text-sm leading-snug">{f.name}</div>
                            <div className="text-xs mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 items-center">
                              <span style={{ color }}>{FACILITY_TYPE_LABEL[f.type] || f.type}</span>
                              <span className="text-slate-400">{f.ownership === "private" ? "Private" : "Public"}</span>
                              {f.emergency_room && <span className="inline-flex items-center gap-0.5 text-rose-600"><Siren className="w-3 h-3" />24h ER</span>}
                              {f.is_family_facility && <span className="inline-flex items-center gap-0.5 text-emerald-700 font-medium"><Home className="w-3 h-3" />Your family physician</span>}
                            </div>
                            <div className="text-xs text-slate-500 mt-1 truncate">
                              {f.departments.length > 0
                                ? f.departments.map(d => d.specialization).join(" · ")
                                : "No bookable departments"}
                            </div>
                          </div>
                          <div className="text-end shrink-0">
                            {f.distance_km !== null && <div className="text-sm font-semibold text-slate-800">{f.distance_km} km</div>}
                            <div className="text-[11px] text-slate-400">{f.district}</div>
                            <div className="text-[11px] text-slate-400">{f.doctor_count} doctor{f.doctor_count === 1 ? "" : "s"}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="h-64 md:h-[460px] order-1 md:order-2">
                    {facilities.length > 0 && (
                      <FacilityPickerMap facilities={visibleFacilities} home={home} highlighted={highlighted}
                        onHighlight={highlightFromMap} onChoose={chooseFacility} />
                    )}
                  </div>
                </div>
              </div>
            )}

            {step === 1 && facility && (
              <div>
                <div className="mb-4 flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                  <FacilityIcon type={facility.type} className="w-5 h-5 text-slate-500" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900">{facility.name}</div>
                    <div className="text-xs text-slate-500">{facility.address || facility.district}{facility.phone ? ` · ${facility.phone}` : ""}</div>
                  </div>
                </div>
                <p className="text-sm text-slate-600 mb-3">Choose a department:</p>
                {facility.departments.length === 0 && <p className="text-sm text-slate-400">This facility has no departments taking bookings.</p>}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {facility.departments.map(d => (
                    <button key={d.specialization} onClick={() => chooseSpec(d.specialization)}
                      className="rounded-xl border border-slate-200 px-4 py-3 text-start hover:border-health-400 hover:bg-health-50 transition">
                      <div className="flex items-center gap-2 text-sm text-slate-800"><Stethoscope className="w-4 h-4 text-health-600" />{d.specialization}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{d.doctors} doctor{d.doctors === 1 ? "" : "s"}</div>
                    </button>
                  ))}
                </div>
                <button onClick={() => setStep(0)} className="btn-secondary text-sm mt-4">Back</button>
              </div>
            )}

            {step === 2 && facility && (
              <div className="space-y-3">
                <p className="text-sm text-slate-600">{spec} at {facility.name}:</p>
                {doctors.length === 0 && <p className="text-sm text-slate-400">No doctors found in this department.</p>}
                {doctors.map(d => (
                  <button key={d.id} onClick={() => chooseDoctor(d)}
                    className="w-full rounded-xl border border-slate-200 p-4 text-start hover:border-health-400 hover:bg-health-50 transition flex items-center gap-4">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-health-100 text-health-800 font-semibold text-sm shrink-0">
                      {d.first_name[0]}{d.last_name[0]}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-slate-900">Dr. {d.first_name} {d.last_name}</div>
                      <div className="text-xs text-slate-500">{d.specialization}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {d.next_available_slot ? `Next: ${format(new Date(d.next_available_slot), "EEE d MMM HH:mm")}` : "No slots in the next week"}
                      </div>
                    </div>
                    <div className="text-end shrink-0">
                      <div className="flex items-center gap-1 text-sm font-medium text-slate-700 justify-end">
                        <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" /> {parseFloat(d.rating).toFixed(1)}
                      </div>
                      <div className="text-xs text-slate-400">{facility.ownership === "public" ? "Public facility" : `${parseFloat(d.fee).toFixed(0)} JOD`}</div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                  </button>
                ))}
                <button onClick={() => setStep(1)} className="btn-secondary text-sm">Back</button>
              </div>
            )}

            {step === 3 && doctor && (
              <div>
                <p className="text-sm text-slate-600 mb-3">Available times for Dr. {doctor.first_name} {doctor.last_name} (next 14 days):</p>
                {days.length === 0 && <p className="text-sm text-slate-400 mb-3">No free slots in the next two weeks.</p>}
                <div className="space-y-3 max-h-72 overflow-y-auto pe-1">
                  {days.map(d => (
                    <div key={d.date}>
                      <div className="text-xs font-medium text-slate-500 mb-1.5">{format(new Date(`${d.date}T00:00`), "EEEE d MMMM")}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {d.slots.map(s => (
                          <button key={s.iso}
                            onClick={() => { setSlot({ date: d.date, time: s.time, iso: s.iso }); setStep(4); }}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                              slot?.iso === s.iso ? "bg-health-600 text-white border-health-600" : "border-slate-200 text-slate-600 hover:border-health-400 hover:bg-health-50"}`}>
                            {s.time}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <button onClick={() => setStep(2)} className="btn-secondary text-sm mt-4">Back</button>
              </div>
            )}

            {step === 4 && doctor && slot && (
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium text-slate-700 mb-2">Visit type</p>
                  <div className="flex gap-2">
                    {doctor.in_person && (
                      <button onClick={() => setVisitType("in-person")}
                        className={`flex-1 rounded-xl border p-3 text-sm flex items-center gap-2 justify-center transition ${visitType === "in-person" ? "border-health-600 bg-health-50 text-health-800 font-medium" : "border-slate-200 text-slate-600"}`}>
                        <MapPin className="w-4 h-4" /> In person
                      </button>
                    )}
                    {doctor.telemedicine && (
                      <button onClick={() => setVisitType("telemedicine")}
                        className={`flex-1 rounded-xl border p-3 text-sm flex items-center gap-2 justify-center transition ${visitType === "telemedicine" ? "border-health-600 bg-health-50 text-health-800 font-medium" : "border-slate-200 text-slate-600"}`}>
                        <Video className="w-4 h-4" /> Video call
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Reason for visit</label>
                  <textarea required rows={3} value={reason} onChange={e => setReason(e.target.value)}
                    placeholder="Briefly describe your symptoms or the purpose of this visit…"
                    className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-health-400 focus:ring-1 focus:ring-health-400" />
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setStep(3)} className="btn-secondary text-sm">Back</button>
                  <button onClick={() => reason.trim() ? (setWizardError(""), setStep(5)) : setWizardError("Please enter a reason for the visit")}
                    className="btn-primary text-sm flex-1 justify-center">Review booking</button>
                </div>
              </div>
            )}

            {step === 5 && doctor && slot && (
              <div className="space-y-4">
                <div className="rounded-xl bg-slate-50 p-4 space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-slate-500">Doctor</span><span className="font-medium text-slate-900">Dr. {doctor.first_name} {doctor.last_name}</span></div>
                  <div className="flex justify-between gap-4"><span className="text-slate-500">Facility</span><span className="text-slate-700 text-end">{facility?.name}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Department</span><span className="text-slate-700">{doctor.specialization}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">When</span><span className="text-slate-700">{format(new Date(slot.iso), "EEEE d MMM yyyy 'at' HH:mm")}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Type</span><span className="text-slate-700">{visitType === "telemedicine" ? "Video call" : "In person"}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Fee</span><span className="text-slate-700">{facility?.ownership === "public" ? "Public facility" : `${parseFloat(doctor.fee).toFixed(0)} JOD`}</span></div>
                  <div className="pt-2 border-t border-slate-200"><span className="text-slate-500">Reason: </span><span className="text-slate-700">{reason}</span></div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setStep(4)} className="btn-secondary text-sm">Back</button>
                  <button onClick={confirmBooking} disabled={busy} className="btn-primary text-sm flex-1 justify-center">
                    {busy ? "Booking…" : "Confirm booking"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Review modal ── */}
      {reviewFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setReviewFor(null)}>
          <div className="card max-w-md w-full" onClick={e => e.stopPropagation()}>
            <h3 className="font-semibold text-slate-900 mb-1">Review Dr. {reviewFor.doctor_first_name} {reviewFor.doctor_last_name}</h3>
            <p className="text-xs text-slate-500 mb-4">Visit on {format(new Date(reviewFor.scheduled_at), "d MMM yyyy")}</p>
            <div className="flex gap-1 mb-4">
              {[1, 2, 3, 4, 5].map(n => (
                <button key={n} onClick={() => setRating(n)} aria-label={`${n} stars`}>
                  <Star className={`w-7 h-7 ${n <= rating ? "text-amber-400 fill-amber-400" : "text-slate-200"}`} />
                </button>
              ))}
            </div>
            <textarea rows={3} value={comment} onChange={e => setComment(e.target.value)}
              placeholder="Share your experience (optional)…"
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-health-400 focus:ring-1 focus:ring-health-400 mb-4" />
            <div className="flex gap-2">
              <button onClick={() => setReviewFor(null)} className="btn-secondary text-sm flex-1 justify-center">Cancel</button>
              <button onClick={submitReview} disabled={busy} className="btn-primary text-sm flex-1 justify-center">{busy ? "Sending…" : "Submit review"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
