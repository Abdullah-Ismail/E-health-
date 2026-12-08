"use client";
import { useEffect, useState } from "react";
import EmergencyAccessGate from "@/components/EmergencyAccessGate";
import { DRUGS } from "@/lib/codes";
import ClinicalDocForms from "@/components/ClinicalDocForms";
import ChartDocuments from "@/components/ChartDocuments";
import { useParams, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import {
  AlertCircle, Plus, X, FileText, Pill, Syringe, FlaskConical, Activity,
  ChevronLeft, Send, Building2, Hospital, Stethoscope, Network, UserCheck,
} from "lucide-react";
import Link from "next/link";
import ImplantsBanner from "@/components/ImplantsBanner";
import DevicesOpticalCard from "@/components/DevicesOpticalCard";

interface Chart {
  patient: { id: string; first_name: string; last_name: string; gender: string; date_of_birth: string; blood_type: string; phone: string; email: string; age: number; national_id?: string; district?: string | null };
  diagnoses: any[]; medications: any[]; allergies: any[]; labResults: any[]; vaccinations: any[]; vitals: any[];
  visits: any[]; viewerFacilityId: string | null; emergencyAccess?: boolean; documents?: any[];
  patientEntered?: { emergencyNotes: any[]; sideEffects: any[]; documents: any[] };
  devices?: any[]; optical?: any[]; donations?: any[];
}

const FACILITY_STYLE: Record<string, string> = {
  hospital: "bg-rose-50 text-rose-700 border-rose-200",
  primary_care: "bg-emerald-50 text-emerald-700 border-emerald-200",
  clinic: "bg-sky-50 text-sky-700 border-sky-200",
  lab: "bg-violet-50 text-violet-700 border-violet-200",
};
const ENCOUNTER_LABEL: Record<string, string> = { emergency: "Emergency", inpatient: "Admission", outpatient: "Outpatient" };

/** Small tag naming the facility a record came from; "(here)" when it is the viewer's own facility. */
function FacilityTag({ name, type, mine }: { name?: string | null; type?: string | null; mine?: boolean }) {
  if (!name) return null;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${FACILITY_STYLE[type || ""] || "bg-slate-50 text-slate-600 border-slate-200"}`}
      title={mine ? "Recorded at your facility" : "Recorded at another facility (shared national record)"}>
      {type === "hospital" ? <Hospital className="w-3 h-3" /> : <Building2 className="w-3 h-3" />}
      {name}{mine ? " (here)" : ""}
    </span>
  );
}

const severityBadge = (s: string) => ({
  mild: "bg-blue-100 text-blue-700", moderate: "bg-amber-100 text-amber-700",
  severe: "bg-red-100 text-red-700", "life-threatening": "bg-red-600 text-white",
}[s] || "bg-slate-100 text-slate-600");

const statusBadge = (s: string) => ({
  active: "bg-green-100 text-green-700", chronic: "bg-blue-100 text-blue-700",
  resolved: "bg-slate-100 text-slate-500", completed: "bg-slate-100 text-slate-500", stopped: "bg-red-100 text-red-600",
}[s] || "bg-slate-100 text-slate-600");

export default function PatientChartPage() {
  const { id } = useParams<{ id: string }>();
  const checkedIn = useSearchParams().get("checkedIn");
  const [chart, setChart] = useState<Chart | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [restricted, setRestricted] = useState<{ message: string; canUse: boolean } | null>(null);

  const [showDxForm, setShowDxForm] = useState(false);
  const [showMedForm, setShowMedForm] = useState(false);
  const [showRxForm, setShowRxForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const [dx, setDx] = useState({ icdCode: "", description: "", severity: "mild", status: "active", notes: "" });
  const [med, setMed] = useState({ name: "", dosage: "", frequency: "", startDate: new Date().toISOString().slice(0,10), endDate: "", notes: "" });
  const [rxMeds, setRxMeds] = useState([{ name: "", dosage: "", frequency: "", duration: "", quantity: "", instructions: "" }]);
  const [validDays, setValidDays] = useState(30);
  const [showAllVisits, setShowAllVisits] = useState(false);

  function load() {
    fetch(`/api/doctor/patients/${id}`).then(r => r.json())
      .then(d => {
        if (d.success) { setChart(d.data); setRestricted(null); }
        else if (d.reason === "patient_choice" || d.reason === "blocked") setRestricted({ message: d.error, canUse: !!d.canUseEmergencyAccess });
        else setError(d.error || "Failed to load");
      })
      .finally(() => setLoading(false));
  }
  useEffect(load, [id]);

  async function submitDiagnosis(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await fetch(`/api/doctor/patients/${id}/diagnoses`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dx),
    });
    const data = await res.json();
    setSaving(false);
    if (data.success) { setShowDxForm(false); setDx({ icdCode: "", description: "", severity: "mild", status: "active", notes: "" }); load(); }
    else alert(data.error || "Failed to add diagnosis");
  }

  async function submitMedication(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await fetch(`/api/doctor/patients/${id}/medications`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(med),
    });
    const data = await res.json();
    setSaving(false);
    if (data.success) { setShowMedForm(false); setMed({ name: "", dosage: "", frequency: "", startDate: new Date().toISOString().slice(0,10), endDate: "", notes: "" }); load(); }
    else alert(data.error || "Failed to add medication");
  }

  async function submitPrescription(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const payload = {
      validDays,
      medications: rxMeds.map(m => ({ ...m, quantity: m.quantity ? Number(m.quantity) : undefined })).filter(m => m.name),
    };
    const res = await fetch(`/api/doctor/patients/${id}/prescriptions`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    const data = await res.json();
    setSaving(false);
    if (data.success) {
      setShowRxForm(false);
      setRxMeds([{ name: "", dosage: "", frequency: "", duration: "", quantity: "", instructions: "" }]);
      alert("Prescription issued — the patient can view and download it from their portal.");
    } else alert(data.error || "Failed to issue prescription");
  }

  if (loading) return <div className="p-8 text-slate-400 text-sm">Loading patient chart…</div>;
  if (restricted) return (
    <div className="p-8 max-w-4xl space-y-4">
      <Link href="/doctor/patients" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ChevronLeft className="w-4 h-4" /> Back to patients</Link>
      <EmergencyAccessGate endpoint={`/api/doctor/patients/${id}/emergency-access`} message={restricted.message} allowed={restricted.canUse} onGranted={load} />
    </div>
  );
  if (error || !chart) return <div className="p-8 text-red-500 text-sm">{error || "Not found"}</div>;

  const { patient } = chart;
  const mine = (facilityId?: string | null) => !!facilityId && facilityId === chart.viewerFacilityId;
  const isUpcoming = (v: any) => new Date(v.scheduled_at) > new Date() && v.status !== "completed";
  const pastVisits = chart.visits.filter((v: any) => !isUpcoming(v));
  const facilitiesSeen: any[] = Array.from(new Map(chart.visits.filter((v: any) => v.facility_name).map((v: any) => [v.facility_id, v])).values());

  return (
    <div className="p-8 max-w-4xl space-y-6">
      <Link href="/doctor/patients" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ChevronLeft className="w-4 h-4" /> Back to patients
      </Link>

      {chart.emergencyAccess && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          You opened this record with emergency access. It closes automatically after 4 hours, and the patient can see that you opened it.
        </div>
      )}

      {checkedIn && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
          <UserCheck className="w-4 h-4 shrink-0" />
          {checkedIn === "already"
            ? "This patient was already checked in today. Their full national record is shown below."
            : "Checked in. A visit was recorded at your facility, the patient was notified, and their full national record is open below."}
        </div>
      )}

      {/* Patient header */}
      <div className="card flex items-center gap-5">
        <div className="w-16 h-16 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
          <span className="text-blue-700 font-bold text-xl">{patient.first_name[0]}{patient.last_name[0]}</span>
        </div>
        <div className="flex-1">
          <h1 className="text-xl font-bold text-slate-900">{patient.first_name} {patient.last_name}</h1>
          <div className="text-sm text-slate-500">
            {patient.age} yrs · {patient.gender} · Blood type: {patient.blood_type || "Unknown"} · {patient.phone}
          </div>
          {(patient.national_id || patient.district) && (
            <div className="text-xs text-slate-400 mt-0.5">
              {patient.national_id && <>National ID {patient.national_id}</>}{patient.district && <> · {patient.district}</>}
            </div>
          )}
        </div>
      </div>

      {/* Allergies */}
      {chart.allergies.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <div className="flex items-center gap-2 mb-2">
            <AlertCircle className="w-4 h-4 text-red-600" />
            <span className="text-sm font-semibold text-red-800">Allergies</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {chart.allergies.map((a: any) => (
              <span key={a.id} className={`${severityBadge(a.severity)} rounded-full px-2.5 py-0.5 text-xs font-medium`}>
                {a.allergen} — {a.reaction}{a.self_reported && <span className="ms-1 opacity-70">(patient reported)</span>}
              </span>
            ))}
          </div>
        </div>
      )}

      <ImplantsBanner devices={chart.devices} donations={chart.donations} />
      {chart.patientEntered && <PatientEntered data={chart.patientEntered} />}

      {/* Shared national record: visits across facilities */}
      <div className="card">
        <div className="flex items-center gap-2 mb-1">
          <Network className="w-5 h-5 text-blue-600" />
          <h2 className="font-semibold text-slate-900">Visit history across facilities</h2>
          <span className="ms-auto text-xs text-slate-400">{pastVisits.length} visits · {facilitiesSeen.length} facilities</span>
        </div>
        <p className="text-xs text-slate-500 mb-3">Shared national record: visits, diagnoses and medications from every clinic and hospital this patient has used.</p>
        {facilitiesSeen.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-4">
            {facilitiesSeen.map((v: any) => <FacilityTag key={v.facility_id} name={v.facility_name} type={v.facility_type} mine={mine(v.facility_id)} />)}
          </div>
        )}
        {chart.visits.length === 0 ? <p className="text-sm text-slate-400">No visits recorded.</p> : (
          <ol className="relative border-s border-slate-200 ms-2 space-y-4">
            {(showAllVisits ? chart.visits : chart.visits.slice(0, 8)).map((v: any) => {
              const upcoming = isUpcoming(v);
              return (
                <li key={v.id} className="ms-4">
                  <span className={`absolute -start-[5px] mt-1.5 w-2.5 h-2.5 rounded-full border-2 border-white ${
                    v.encounter_type === "emergency" ? "bg-red-500" : v.encounter_type === "inpatient" ? "bg-amber-500" : upcoming ? "bg-slate-300" : "bg-blue-500"}`} />
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-xs font-medium text-slate-500">{format(new Date(v.scheduled_at), "d MMM yyyy")}</span>
                    <FacilityTag name={v.facility_name} type={v.facility_type} mine={mine(v.facility_id)} />
                    {v.encounter_type && v.encounter_type !== "outpatient" && (
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${v.encounter_type === "emergency" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>
                        {ENCOUNTER_LABEL[v.encounter_type] || v.encounter_type}
                      </span>
                    )}
                    {upcoming && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">Upcoming · {v.status}</span>}
                  </div>
                  <div className="text-sm text-slate-900 mt-1">{v.reason}</div>
                  <div className="text-xs text-slate-400 flex items-center gap-1">
                    <Stethoscope className="w-3 h-3" /> Dr. {v.doctor_first_name} {v.doctor_last_name} · {v.specialization}
                  </div>
                  {(v.diagnoses.length > 0 || v.medications.length > 0 || v.lab_count > 0) && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {v.diagnoses.map((d: any, i: number) => (
                        <span key={"d" + i} className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] text-blue-700"><span className="font-mono">{d.icd_code}</span> {d.description}</span>
                      ))}
                      {v.medications.map((m: string, i: number) => (
                        <span key={"m" + i} className="rounded-md bg-green-50 px-1.5 py-0.5 text-[11px] text-green-700">Rx {m}</span>
                      ))}
                      {v.lab_count > 0 && <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] text-violet-700">{v.lab_count} lab result{v.lab_count > 1 ? "s" : ""}</span>}
                    </div>
                  )}
                  {v.notes && <div className="mt-1 text-xs text-slate-500 italic">{v.notes}</div>}
                  {v.patient_note && <div className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900"><span className="font-medium">Patient&apos;s note for this visit:</span> {v.patient_note}</div>}
                </li>
              );
            })}
          </ol>
        )}
        {chart.visits.length > 8 && (
          <button onClick={() => setShowAllVisits(s => !s)} className="mt-3 text-xs text-blue-600 hover:underline">
            {showAllVisits ? "Show fewer" : `Show all ${chart.visits.length} visits`}
          </button>
        )}
      </div>

      {/* Diagnoses */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2"><FileText className="w-5 h-5 text-blue-600" /><h2 className="font-semibold text-slate-900">Diagnoses</h2></div>
          <button onClick={() => setShowDxForm(s => !s)} className="btn-secondary text-xs px-3 py-1.5 gap-1">
            {showDxForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />} {showDxForm ? "Cancel" : "Add diagnosis"}
          </button>
        </div>

        {showDxForm && (
          <form onSubmit={submitDiagnosis} className="mb-4 rounded-xl bg-slate-50 p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="ICD-10 code (e.g. E11.9)" value={dx.icdCode}
                onChange={e => setDx(d => ({ ...d, icdCode: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400" />
              <select value={dx.severity} onChange={e => setDx(d => ({ ...d, severity: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white outline-none focus:border-blue-400">
                <option value="mild">Mild</option><option value="moderate">Moderate</option><option value="severe">Severe</option>
              </select>
            </div>
            <input required placeholder="Description (e.g. Type 2 Diabetes Mellitus)" value={dx.description}
              onChange={e => setDx(d => ({ ...d, description: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400" />
            <select value={dx.status} onChange={e => setDx(d => ({ ...d, status: e.target.value }))}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white outline-none focus:border-blue-400">
              <option value="active">Active</option><option value="chronic">Chronic</option><option value="resolved">Resolved</option>
            </select>
            <textarea placeholder="Notes (optional)" rows={2} value={dx.notes}
              onChange={e => setDx(d => ({ ...d, notes: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400 resize-none" />
            <button type="submit" disabled={saving} className="btn-primary text-sm px-4 py-2 gap-2"><Send className="w-3.5 h-3.5" />Save diagnosis</button>
          </form>
        )}

        {chart.diagnoses.length === 0 ? <p className="text-sm text-slate-400">No diagnoses recorded.</p> : (
          <div className="space-y-2">
            {chart.diagnoses.map((d: any) => (
              <div key={d.id} className="flex items-center justify-between border-b border-slate-50 pb-2 last:border-0">
                <div>
                  <span className="font-medium text-slate-900 text-sm">{d.description}</span>
                  <span className="text-xs text-slate-400 ms-2 font-mono">{d.icd_code}</span>
                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                    {format(new Date(d.diagnosed_at), "d MMM yyyy")}
                    {d.doctor_first_name && <span>· Dr. {d.doctor_first_name} {d.doctor_last_name}</span>}
                    <FacilityTag name={d.facility_name} type={d.facility_type} mine={mine(d.facility_id)} />
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <span className={`${severityBadge(d.severity)} rounded-full px-2 py-0.5 text-xs font-medium`}>{d.severity}</span>
                  <span className={`${statusBadge(d.status)} rounded-full px-2 py-0.5 text-xs font-medium`}>{d.status}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Medications */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2"><Pill className="w-5 h-5 text-blue-600" /><h2 className="font-semibold text-slate-900">Medications</h2></div>
          <button onClick={() => setShowMedForm(s => !s)} className="btn-secondary text-xs px-3 py-1.5 gap-1">
            {showMedForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />} {showMedForm ? "Cancel" : "Add medication"}
          </button>
        </div>

        {showMedForm && (
          <form onSubmit={submitMedication} className="mb-4 rounded-xl bg-slate-50 p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Medication name" list="atc-drugs" value={med.name}
                onChange={e => setMed(m => ({ ...m, name: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400" />
              <input required placeholder="Dosage (e.g. 500mg)" value={med.dosage}
                onChange={e => setMed(m => ({ ...m, dosage: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400" />
            </div>
            <input required placeholder="Frequency (e.g. Twice daily)" value={med.frequency}
              onChange={e => setMed(m => ({ ...m, frequency: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400" />
            <div className="grid grid-cols-2 gap-3">
              <input type="date" required value={med.startDate}
                onChange={e => setMed(m => ({ ...m, startDate: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400" />
              <input type="date" placeholder="End date (optional)" value={med.endDate}
                onChange={e => setMed(m => ({ ...m, endDate: e.target.value }))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400" />
            </div>
            <button type="submit" disabled={saving} className="btn-primary text-sm px-4 py-2 gap-2"><Send className="w-3.5 h-3.5" />Save medication</button>
          </form>
        )}

        {chart.medications.length === 0 ? <p className="text-sm text-slate-400">No active medications.</p> : (
          <div className="space-y-2">
            {chart.medications.map((m: any) => (
              <div key={m.id} className="flex items-center justify-between border-b border-slate-50 pb-2 last:border-0">
                <div>
                  <span className="font-medium text-slate-900 text-sm">{m.name} {m.dosage}{m.atc_code && <span className="ms-1.5 font-mono text-[10px] font-normal text-slate-400">ATC {m.atc_code}</span>}</span>
                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                    {m.frequency} · since {format(new Date(m.start_date), "d MMM yyyy")}
                    {m.doctor_first_name && <span>· Dr. {m.doctor_first_name} {m.doctor_last_name}</span>}
                    {m.self_reported && <span className="rounded bg-amber-50 px-1.5 text-amber-800">patient reported</span>}
                    <FacilityTag name={m.facility_name} type={m.facility_type} mine={mine(m.facility_id)} />
                  </div>
                </div>
                <span className={`${statusBadge(m.status)} rounded-full px-2 py-0.5 text-xs font-medium`}>{m.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <DevicesOpticalCard patientId={id as string} devices={chart.devices} optical={chart.optical} onSaved={load} />

      {/* Issue prescription */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2"><Pill className="w-5 h-5 text-blue-600" /><h2 className="font-semibold text-slate-900">Issue prescription</h2></div>
          <button onClick={() => setShowRxForm(s => !s)} className="btn-secondary text-xs px-3 py-1.5 gap-1">
            {showRxForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />} {showRxForm ? "Cancel" : "New prescription"}
          </button>
        </div>
        {!showRxForm ? (
          <p className="text-sm text-slate-400">Issue a formal e-prescription — the patient gets a QR code and downloadable PDF in their portal.</p>
        ) : (
          <form onSubmit={submitPrescription} className="space-y-3">
            {rxMeds.map((m, i) => (
              <div key={i} className="rounded-xl bg-slate-50 p-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input required placeholder="Medication name" list="atc-drugs" value={m.name}
                    onChange={e => setRxMeds(arr => arr.map((x, j) => j === i ? { ...x, name: e.target.value } : x))}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400" />
                  <input required placeholder="Dosage" value={m.dosage}
                    onChange={e => setRxMeds(arr => arr.map((x, j) => j === i ? { ...x, dosage: e.target.value } : x))}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400" />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input required placeholder="Frequency" value={m.frequency}
                    onChange={e => setRxMeds(arr => arr.map((x, j) => j === i ? { ...x, frequency: e.target.value } : x))}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400" />
                  <input placeholder="Duration (e.g. 10 days)" value={m.duration}
                    onChange={e => setRxMeds(arr => arr.map((x, j) => j === i ? { ...x, duration: e.target.value } : x))}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400" />
                  <input type="number" placeholder="Quantity" value={m.quantity}
                    onChange={e => setRxMeds(arr => arr.map((x, j) => j === i ? { ...x, quantity: e.target.value } : x))}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400" />
                </div>
                {rxMeds.length > 1 && (
                  <button type="button" onClick={() => setRxMeds(arr => arr.filter((_, j) => j !== i))}
                    className="text-xs text-red-500 hover:underline">Remove</button>
                )}
              </div>
            ))}
            <button type="button" onClick={() => setRxMeds(arr => [...arr, { name: "", dosage: "", frequency: "", duration: "", quantity: "", instructions: "" }])}
              className="text-xs text-blue-600 hover:underline flex items-center gap-1">
              <Plus className="w-3 h-3" /> Add another medication
            </button>
            <div className="flex items-center gap-2">
              <label className="text-sm text-slate-600">Valid for</label>
              <input type="number" min={1} max={365} value={validDays} onChange={e => setValidDays(Number(e.target.value))}
                className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-blue-400" />
              <span className="text-sm text-slate-600">days</span>
            </div>
            <button type="submit" disabled={saving} className="btn-primary text-sm px-4 py-2 gap-2"><Send className="w-3.5 h-3.5" />Issue prescription</button>
          </form>
        )}
      </div>

      {/* Recent vitals */}
      {chart.vitals.length > 0 && (
        <div className="card">
          <div className="flex items-center gap-2 mb-4"><Activity className="w-5 h-5 text-blue-600" /><h2 className="font-semibold text-slate-900">Recent vitals</h2></div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {chart.vitals[0] && [
              ["Blood pressure", chart.vitals[0].blood_pressure_systolic ? `${chart.vitals[0].blood_pressure_systolic}/${chart.vitals[0].blood_pressure_diastolic}` : "—", "mmHg"],
              ["Heart rate", chart.vitals[0].heart_rate ?? "—", "bpm"],
              ["Weight", chart.vitals[0].weight ?? "—", "kg"],
              ["Glucose", chart.vitals[0].blood_glucose ?? "—", "mg/dL"],
            ].map(([label, val, unit]) => (
              <div key={label as string} className="rounded-xl bg-slate-50 p-3">
                <div className="text-xs text-slate-500">{label}</div>
                <div className="text-lg font-bold text-slate-900">{val} <span className="text-xs font-normal text-slate-400">{unit}</span></div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Lab results + vaccinations side by side */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="card">
          <div className="flex items-center gap-2 mb-3"><FlaskConical className="w-5 h-5 text-blue-600" /><h2 className="font-semibold text-slate-900 text-sm">Recent labs</h2></div>
          {chart.labResults.length === 0 ? <p className="text-xs text-slate-400">No lab results.</p> : (
            <div className="space-y-2">
              {chart.labResults.slice(0, 8).map((l: any) => (
                <div key={l.id} className="text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-700">{l.test_name}{l.loinc_code && <span className="ms-1.5 font-mono text-[10px] text-slate-400">{l.loinc_code}</span>}</span>
                    <span className={["high", "low", "critical"].includes(l.status) ? "text-amber-700 font-medium" : "text-slate-500"}>{l.value} {l.unit}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">{format(new Date(l.tested_at), "d MMM yyyy")}{(l.facility_name || l.lab_name) ? ` · ${l.facility_name || l.lab_name}` : ""}</div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="card">
          <div className="flex items-center gap-2 mb-3"><Syringe className="w-5 h-5 text-blue-600" /><h2 className="font-semibold text-slate-900 text-sm">Vaccinations</h2></div>
          {chart.vaccinations.length === 0 ? <p className="text-xs text-slate-400">No vaccinations recorded.</p> : (
            <div className="space-y-2">
              {chart.vaccinations.slice(0, 8).map((v: any) => (
                <div key={v.id} className="text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-700">{v.vaccine_name} <span className="text-xs text-slate-400">{v.dose}</span></span>
                    <span className="text-slate-500">{format(new Date(v.administered_at), "d MMM yyyy")}</span>
                  </div>
                  {(v.facility_name || v.location) && <div className="text-[11px] text-slate-400">{v.facility_name || v.location}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <ChartDocuments documents={chart.documents ?? []} />
      <ClinicalDocForms patientId={id as string} visits={chart.visits} viewerFacilityId={chart.viewerFacilityId} onSaved={load} />
      <datalist id="atc-drugs">{DRUGS.map(d => <option key={d.code + d.name} value={d.name}>ATC {d.code}</option>)}</datalist>
    </div>
  );
}

/** Notes, side effects and documents the patient recorded themselves: useful, but not clinically verified. */
function PatientEntered({ data }: { data: NonNullable<Chart["patientEntered"]> }) {
  if (!data.emergencyNotes.length && !data.sideEffects.length && !data.documents.length) return null;
  return (
    <div className="card border-amber-200" data-section="patient-entered">
      <div className="mb-1 flex items-center gap-2">
        <UserCheck className="w-5 h-5 text-amber-600" />
        <h2 className="font-semibold text-slate-900">Written by the patient</h2>
      </div>
      <p className="mb-3 text-xs text-slate-500">Entered by the patient or a parent; not checked by a clinician.</p>
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Emergency notes</div>
          {data.emergencyNotes.length === 0 ? <p className="text-xs text-slate-400">None</p> : data.emergencyNotes.map((n: any) => (
            <div key={n.id} className="mb-2 text-sm"><div className="font-medium text-slate-800">{n.subject}</div><div className="whitespace-pre-line text-xs text-slate-600">{n.body}</div></div>
          ))}
        </div>
        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Side effects noticed</div>
          {data.sideEffects.length === 0 ? <p className="text-xs text-slate-400">None</p> : data.sideEffects.map((x: any) => (
            <div key={x.id} className="mb-2 text-sm">
              <span className="font-medium text-slate-800">{x.medicine}</span>: {x.effect}
              <div className="text-xs text-slate-500">{x.severity} · from {format(new Date(x.started_on), "d MMM yyyy")}{x.ended_on ? ` to ${format(new Date(x.ended_on), "d MMM yyyy")}` : ""}</div>
            </div>
          ))}
        </div>
        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Uploaded documents</div>
          {data.documents.length === 0 ? <p className="text-xs text-slate-400">None</p> : data.documents.map((d: any) => (
            <a key={d.id} href={d.file_url} target="_blank" rel="noreferrer" className="mb-1.5 flex items-center gap-1.5 text-sm text-blue-700 hover:underline">
              <FileText className="w-3.5 h-3.5 shrink-0" /> {d.title}<span className="text-xs text-slate-400">{d.kind}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
