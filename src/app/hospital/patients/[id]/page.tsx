"use client";
import RelativeUpdatesCard from "@/components/RelativeUpdatesCard";
import ImplantsBanner from "@/components/ImplantsBanner";
import { useCallback, useEffect, useState } from "react";
import EmergencyAccessGate from "@/components/EmergencyAccessGate";
import { LAB_TESTS, findLabTest } from "@/lib/codes";
import ChartDocuments from "@/components/ChartDocuments";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import {
  AlertCircle, ChevronLeft, FlaskConical, ScanLine, Plus, X, Building2, Hospital, UserCheck, Network,
  ClipboardList, HeartPulse, Pill, Syringe, Trash2, Microscope,
} from "lucide-react";

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Chart {
  patient: { id: string; first_name: string; last_name: string; gender: string; date_of_birth: string; blood_type: string | null; phone: string; national_id: string; district: string | null; age: number };
  diagnoses: any[]; medications: any[]; allergies: any[]; labResults: any[]; vaccinations: any[]; vitals: any[]; visits: any[]; imaging: any[];
  documents?: any[]; devices?: any[]; donations?: any[];
  visitsHere: { id: string; scheduled_at: string; reason: string; encounter_type: string | null }[];
  viewerFacilityId: string; viewerFacilityName: string;
  file: { mrn: string; registered_at: string } | null;
}

const FACILITY_STYLE: Record<string, string> = {
  hospital: "bg-rose-50 text-rose-700 border-rose-200",
  primary_care: "bg-emerald-50 text-emerald-700 border-emerald-200",
  clinic: "bg-sky-50 text-sky-700 border-sky-200",
  lab: "bg-violet-50 text-violet-700 border-violet-200",
};
const ENCOUNTER: Record<string, string> = { emergency: "Emergency", inpatient: "Admission", outpatient: "Outpatient" };
const LAB_STATUS: Record<string, string> = { normal: "badge-normal", low: "badge-low", high: "badge-high", critical: "badge-critical" };
const MODALITIES = ["X-ray", "Ultrasound", "CT", "MRI", "Mammography", "Echo"];
const nowLocal = () => format(new Date(), "yyyy-MM-dd'T'HH:mm");
const groupId = (id: string) => id.replace(/(\d{4})(?=\d)/g, "$1 ");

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

function Section({ icon: Icon, title, count, children, action }: { icon: any; title: string; count?: number; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="card">
      <div className="flex items-center gap-2 mb-4">
        <Icon className="w-4 h-4 text-indigo-600" />
        <h2 className="font-semibold text-slate-900">{title}</h2>
        {count !== undefined && <span className="text-xs text-slate-400">{count}</span>}
        <div className="ms-auto">{action}</div>
      </div>
      {children}
    </div>
  );
}

const input = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400 bg-white";
const emptyLab = () => ({ testName: "", value: "", unit: "", referenceRange: "", status: "normal" });

export default function HospitalPatientPage() {
  const { id } = useParams<{ id: string }>();
  const checkedIn = useSearchParams().get("checkedIn");
  const [chart, setChart] = useState<Chart | null>(null);
  const [error, setError] = useState("");
  const [restricted, setRestricted] = useState<{ message: string; canUse: boolean } | null>(null);
  const [notice, setNotice] = useState("");

  const [form, setForm] = useState<"" | "lab" | "imaging" | "pathology">("");
  const [path, setPath] = useState({ specimen: "", procedure: "", collectedAt: nowLocal(), gross: "", microscopic: "", diagnosis: "", pathologist: "", status: "final" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [visitId, setVisitId] = useState("");
  const [lab, setLab] = useState({ testedAt: nowLocal(), labName: "", results: [emptyLab()] });
  const [img, setImg] = useState({ modality: "X-ray", bodyPart: "", studyName: "", performedAt: nowLocal(), findings: "", impression: "", radiologist: "", status: "final" });

  const load = useCallback(() => {
    fetch(`/api/hospital/patients/${id}`).then(r => r.json())
      .then(d => {
        if (!d.success) {
          if (d.reason === "patient_choice" || d.reason === "blocked") setRestricted({ message: d.error, canUse: !!d.canUseEmergencyAccess });
          else setError(d.error || "Failed to load");
          return;
        }
        setRestricted(null);
        setChart(d.data);
        setVisitId(v => v || d.data.visitsHere[0]?.id || "");
      })
      .catch(() => setError("Network error"));
  }, [id]);
  useEffect(load, [load]);

  function openForm(f: "lab" | "imaging" | "pathology") { setForm(f); setFormError(""); setNotice(""); }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setFormError("");
    const url = `/api/hospital/patients/${id}/${form === "lab" ? "labs" : form}`;
    const payload = form === "pathology"
      ? { ...path, appointmentId: visitId, collectedAt: new Date(path.collectedAt).toISOString() }
      : form === "lab"
      ? { appointmentId: visitId, testedAt: new Date(lab.testedAt).toISOString(), labName: lab.labName, results: lab.results.filter(r => r.testName || r.value) }
      : { ...img, appointmentId: visitId, performedAt: new Date(img.performedAt).toISOString() };
    const d = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(r => r.json()).catch(() => ({ success: false, error: "Network error" }));
    setSaving(false);
    if (!d.success) {
      const fields = d.fields ? Object.entries(d.fields).map(([k, v]) => `${k}: ${v}`).join(" · ") : "";
      setFormError(fields || d.error || "Could not save");
      return;
    }
    setNotice(`${d.message}. The patient has been notified, and every facility that treats them can now see it.`);
    setForm("");
    setLab({ testedAt: nowLocal(), labName: "", results: [emptyLab()] });
    setPath({ specimen: "", procedure: "", collectedAt: nowLocal(), gross: "", microscopic: "", diagnosis: "", pathologist: "", status: "final" });
    setImg({ modality: "X-ray", bodyPart: "", studyName: "", performedAt: nowLocal(), findings: "", impression: "", radiologist: "", status: "final" });
    load();
  }

  if (restricted) return (
    <div className="p-8 max-w-xl space-y-4">
      <Link href="/hospital/patients" className="text-sm text-slate-500 hover:text-indigo-700 flex items-center gap-1"><ChevronLeft className="w-4 h-4" /> Patients</Link>
      <EmergencyAccessGate endpoint={`/api/hospital/patients/${id}/emergency-access`} allowed={restricted.canUse}
        message={restricted.canUse ? restricted.message : `${restricted.message.split(". In an emergency")[0]}.`} onGranted={load} />
    </div>
  );
  if (error) return (
    <div className="p-8 max-w-xl">
      <Link href="/hospital/patients" className="text-sm text-slate-500 hover:text-indigo-700 flex items-center gap-1 mb-4"><ChevronLeft className="w-4 h-4" /> Patients</Link>
      <div className="card text-sm text-red-600">{error}</div>
    </div>
  );
  if (!chart) return <div className="p-8 text-slate-400 text-sm">Loading national record…</div>;

  const { patient } = chart;
  const mine = (fid?: string | null) => !!fid && fid === chart.viewerFacilityId;
  const allRecords = [...chart.diagnoses, ...chart.labResults, ...chart.imaging, ...chart.medications, ...chart.vaccinations];
  const facilitiesInRecord = new Set([...chart.visits, ...allRecords].map(r => r.facility_id).filter(Boolean));
  const outside = allRecords.filter(r => r.facility_id && !mine(r.facility_id)).length;
  const latest = chart.vitals[0];

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      <Link href="/hospital/patients" className="text-sm text-slate-500 hover:text-indigo-700 flex items-center gap-1"><ChevronLeft className="w-4 h-4" /> Patients</Link>

      {checkedIn && checkedIn !== "already" && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
          <UserCheck className="w-4 h-4" /> Checked in{checkedIn === "walk-in" ? " as a walk-in" : ""}. The assigned doctor and the patient have been notified.
        </div>
      )}
      {notice && <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800">{notice}</div>}

      {/* Header */}
      <div className="card flex flex-wrap items-center gap-5">
        <div className="w-14 h-14 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-lg">
          {patient.first_name[0]}{patient.last_name[0]}
        </div>
        <div className="flex-1 min-w-[200px]">
          <h1 className="text-xl font-bold text-slate-900">{patient.first_name} {patient.last_name}</h1>
          <div className="text-sm text-slate-500 capitalize">
            {patient.gender} · {patient.age} yrs · born {format(new Date(patient.date_of_birth), "d MMM yyyy")}
            {patient.blood_type ? ` · blood ${patient.blood_type}` : ""}{patient.district ? ` · ${patient.district}` : ""}
          </div>
          <div className="text-xs text-slate-400 font-mono mt-0.5">National ID {groupId(patient.national_id)}
            {chart.file && <span className="text-indigo-600"> · File {chart.file.mrn} (since {format(new Date(chart.file.registered_at), "MMM yyyy")})</span>}</div>
        </div>
        <div className="flex gap-2">
          <button onClick={() => openForm("lab")} className="btn-primary bg-indigo-600 hover:bg-indigo-700 focus:ring-indigo-400"><FlaskConical className="w-4 h-4" /> Add lab results</button>
          <button onClick={() => openForm("imaging")} className="btn-secondary"><ScanLine className="w-4 h-4" /> Add imaging report</button>
          <button onClick={() => openForm("pathology")} className="btn-secondary"><Microscope className="w-4 h-4" /> Add pathology report</button>
        </div>
      </div>

      {chart.allergies.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <div><span className="font-semibold">Allergies: </span>{chart.allergies.map(a => `${a.allergen}${a.severity ? ` (${a.severity})` : ""}`).join(", ")}</div>
        </div>
      )}

      <ImplantsBanner devices={chart.devices} donations={chart.donations} />

      <div className="rounded-xl border border-indigo-100 bg-white px-4 py-3 text-sm text-slate-600 flex items-center gap-2">
        <Network className="w-4 h-4 text-indigo-500 shrink-0" />
        National record from {Math.max(facilitiesInRecord.size, 1)} facilit{facilitiesInRecord.size === 1 ? "y" : "ies"}: {outside} entr{outside === 1 ? "y" : "ies"} came from outside {chart.viewerFacilityName}.
        {latest && <span className="ms-auto text-xs text-slate-400">Latest vitals {format(new Date(latest.recorded_at), "d MMM yyyy")}: {latest.blood_pressure_systolic ? `BP ${latest.blood_pressure_systolic}/${latest.blood_pressure_diastolic}` : ""}{latest.heart_rate ? ` · HR ${latest.heart_rate}` : ""}{latest.blood_glucose ? ` · glucose ${latest.blood_glucose}` : ""}</span>}
      </div>

      {/* Result entry */}
      {form && (
        <form onSubmit={submit} className="card border-indigo-200 space-y-4">
          <div className="flex items-center">
            <h2 className="font-semibold text-slate-900">{form === "lab" ? "Record lab results" : form === "imaging" ? "Record imaging report" : "Record pathology report"}</h2>
            <span className="ms-2 text-xs text-slate-400">saved to the national record as {chart.viewerFacilityName}</span>
            <button type="button" onClick={() => setForm("")} className="ms-auto text-slate-400 hover:text-slate-600" aria-label="Close"><X className="w-5 h-5" /></button>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            <label className="text-xs text-slate-500">Visit at your facility
              <select value={visitId} onChange={e => setVisitId(e.target.value)} className={input + " mt-1"}>
                <option value="">Not linked to a visit</option>
                {chart.visitsHere.map(v => (
                  <option key={v.id} value={v.id}>{format(new Date(v.scheduled_at), "d MMM yyyy HH:mm")} · {ENCOUNTER[v.encounter_type || "outpatient"]} · {v.reason.slice(0, 50)}</option>
                ))}
              </select>
            </label>
            {form === "lab" ? (
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-slate-500">Sample taken
                  <input type="datetime-local" required value={lab.testedAt} max={nowLocal()} onChange={e => setLab({ ...lab, testedAt: e.target.value })} className={input + " mt-1"} />
                </label>
                <label className="text-xs text-slate-500">Laboratory
                  <input value={lab.labName} onChange={e => setLab({ ...lab, labName: e.target.value })} placeholder={`${chart.viewerFacilityName} laboratory`} className={input + " mt-1"} />
                </label>
              </div>
            ) : form === "pathology" ? (
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-slate-500">Specimen collected
                  <input type="datetime-local" required value={path.collectedAt} max={nowLocal()} onChange={e => setPath({ ...path, collectedAt: e.target.value })} className={input + " mt-1"} />
                </label>
                <label className="text-xs text-slate-500">Status
                  <select value={path.status} onChange={e => setPath({ ...path, status: e.target.value })} className={input + " mt-1"}>
                    <option value="final">Final report</option><option value="pending">Received, report pending</option>
                  </select>
                </label>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-slate-500">Performed
                  <input type="datetime-local" required value={img.performedAt} max={nowLocal()} onChange={e => setImg({ ...img, performedAt: e.target.value })} className={input + " mt-1"} />
                </label>
                <label className="text-xs text-slate-500">Status
                  <select value={img.status} onChange={e => setImg({ ...img, status: e.target.value })} className={input + " mt-1"}>
                    <option value="final">Final</option><option value="preliminary">Preliminary</option>
                  </select>
                </label>
              </div>
            )}
          </div>

          {form === "lab" ? (
            <div className="space-y-2">
              <div className="hidden md:grid grid-cols-[2fr_1fr_1fr_1.3fr_1fr_auto] gap-2 text-[11px] uppercase tracking-wide text-slate-400">
                <span>Test</span><span>Value</span><span>Unit</span><span>Reference range</span><span>Flag</span><span />
              </div>
              {lab.results.map((r, i) => {
                const set = (k: string, v: string) => setLab({ ...lab, results: lab.results.map((x, j) => {
                  if (j !== i) return x;
                  const next = { ...x, [k]: v };
                  // Picking a test from the catalogue fills its usual unit and range (LOINC-coded on save)
                  const t = k === "testName" ? findLabTest(v) : null;
                  if (t) { if (!x.unit) next.unit = t.unit; if (!x.referenceRange) next.referenceRange = t.range; }
                  return next;
                }) });
                const coded = findLabTest(r.testName);
                return (
                  <div key={i} className="grid grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1.3fr_1fr_auto] gap-2">
                    <div>
                      <input required placeholder="e.g. HbA1c" list="loinc-tests" value={r.testName} onChange={e => set("testName", e.target.value)} className={input} />
                      {r.testName && <div className={`mt-0.5 text-[10px] ${coded ? "text-emerald-600" : "text-slate-400"}`}>{coded ? `LOINC ${coded.code}` : "Not in the coded test list"}</div>}
                    </div>
                    <input required placeholder="7.2" value={r.value} onChange={e => set("value", e.target.value)} className={input} />
                    <input placeholder="%" value={r.unit} onChange={e => set("unit", e.target.value)} className={input} />
                    <input placeholder="4.0–5.6" value={r.referenceRange} onChange={e => set("referenceRange", e.target.value)} className={input} />
                    <select value={r.status} onChange={e => set("status", e.target.value)} className={input}>
                      <option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="critical">Critical</option>
                    </select>
                    <button type="button" disabled={lab.results.length === 1} onClick={() => setLab({ ...lab, results: lab.results.filter((_, j) => j !== i) })}
                      className="text-slate-300 hover:text-red-500 disabled:opacity-30 px-1" aria-label="Remove row"><Trash2 className="w-4 h-4" /></button>
                  </div>
                );
              })}
              <datalist id="loinc-tests">{LAB_TESTS.map(t => <option key={t.code} value={t.name}>{t.panel ? `${t.panel} · ` : ""}LOINC {t.code}</option>)}</datalist>
              {lab.results.length < 20 && (
                <button type="button" onClick={() => setLab({ ...lab, results: [...lab.results, emptyLab()] })} className="text-xs text-indigo-600 hover:underline flex items-center gap-1">
                  <Plus className="w-3 h-3" /> Add another test
                </button>
              )}
            </div>
          ) : form === "pathology" ? (
            <div className="grid md:grid-cols-2 gap-3">
              <label className="text-xs text-slate-500">Specimen
                <input required placeholder="e.g. Skin, upper back — excision" value={path.specimen} onChange={e => setPath({ ...path, specimen: e.target.value })} className={input + " mt-1"} />
              </label>
              <label className="text-xs text-slate-500">Procedure
                <input placeholder="e.g. Excisional biopsy" value={path.procedure} onChange={e => setPath({ ...path, procedure: e.target.value })} className={input + " mt-1"} />
              </label>
              <label className="text-xs text-slate-500">Gross description
                <textarea rows={3} value={path.gross} onChange={e => setPath({ ...path, gross: e.target.value })} className={input + " mt-1"} />
              </label>
              <label className="text-xs text-slate-500">Microscopic description
                <textarea rows={3} value={path.microscopic} onChange={e => setPath({ ...path, microscopic: e.target.value })} className={input + " mt-1"} />
              </label>
              <label className="text-xs text-slate-500">Diagnosis
                <input required value={path.diagnosis} onChange={e => setPath({ ...path, diagnosis: e.target.value })} className={input + " mt-1"} />
              </label>
              <label className="text-xs text-slate-500">Pathologist
                <input placeholder="Dr. …" value={path.pathologist} onChange={e => setPath({ ...path, pathologist: e.target.value })} className={input + " mt-1"} />
              </label>
            </div>
          ) : (
            <div className="grid md:grid-cols-3 gap-3">
              <label className="text-xs text-slate-500">Modality
                <select value={img.modality} onChange={e => setImg({ ...img, modality: e.target.value })} className={input + " mt-1"}>
                  {MODALITIES.map(m => <option key={m}>{m}</option>)}
                </select>
              </label>
              <label className="text-xs text-slate-500">Study
                <input required placeholder="e.g. Chest X-ray PA view" value={img.studyName} onChange={e => setImg({ ...img, studyName: e.target.value })} className={input + " mt-1"} />
              </label>
              <label className="text-xs text-slate-500">Body part
                <input placeholder="Chest" value={img.bodyPart} onChange={e => setImg({ ...img, bodyPart: e.target.value })} className={input + " mt-1"} />
              </label>
              <label className="text-xs text-slate-500 md:col-span-3">Findings
                <textarea rows={3} value={img.findings} onChange={e => setImg({ ...img, findings: e.target.value })} className={input + " mt-1"} />
              </label>
              <label className="text-xs text-slate-500 md:col-span-2">Impression
                <input required value={img.impression} onChange={e => setImg({ ...img, impression: e.target.value })} className={input + " mt-1"} />
              </label>
              <label className="text-xs text-slate-500">Radiologist
                <input placeholder="Dr. …" value={img.radiologist} onChange={e => setImg({ ...img, radiologist: e.target.value })} className={input + " mt-1"} />
              </label>
            </div>
          )}

          {formError && <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{formError}</div>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setForm("")} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary bg-indigo-600 hover:bg-indigo-700 focus:ring-indigo-400">
              {saving ? "Saving…" : "Save to national record"}
            </button>
          </div>
        </form>
      )}

      <RelativeUpdatesCard patientId={chart.patient.id} />

      <ChartDocuments documents={chart.documents ?? []} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Section icon={FlaskConical} title="Lab results" count={chart.labResults.length}>
          {chart.labResults.length === 0 ? <p className="text-sm text-slate-400">No lab results yet.</p> : (
            <div className="space-y-2 max-h-96 overflow-y-auto pe-1">
              {chart.labResults.map(l => (
                <div key={l.id} className="flex items-start gap-3 border-b border-slate-50 pb-2 last:border-0">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-800">{l.test_name}</div>
                    <div className="text-xs text-slate-400">{format(new Date(l.tested_at), "d MMM yyyy")}{l.reference_range ? ` · ref ${l.reference_range}` : ""}</div>
                    <div className="mt-1"><FacilityTag name={l.facility_name || l.lab_name} type={l.facility_type} mine={mine(l.facility_id)} /></div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="text-sm font-semibold text-slate-900">{l.value} <span className="text-xs font-normal text-slate-400">{l.unit}</span></div>
                    {l.status && <span className={LAB_STATUS[l.status]}>{l.status}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section icon={ScanLine} title="Imaging" count={chart.imaging.length}>
          {chart.imaging.length === 0 ? <p className="text-sm text-slate-400">No imaging studies yet.</p> : (
            <div className="space-y-3 max-h-96 overflow-y-auto pe-1">
              {chart.imaging.map(s => (
                <div key={s.id} className="border-b border-slate-50 pb-3 last:border-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">{s.modality}</span>
                    <span className="text-sm font-medium text-slate-800">{s.study_name}</span>
                    {s.status === "preliminary" && <span className="text-[11px] text-amber-600">preliminary</span>}
                  </div>
                  <div className="text-sm text-slate-600 mt-1">{s.impression}</div>
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-400">
                    {format(new Date(s.performed_at), "d MMM yyyy")}{s.accession_number ? ` · ${s.accession_number}` : ""}{s.radiologist ? ` · ${s.radiologist}` : ""}
                    <FacilityTag name={s.facility_name} type={s.facility_type} mine={mine(s.facility_id)} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      <Section icon={ClipboardList} title="Visits across all facilities" count={chart.visits.length}>
        {chart.visits.length === 0 ? <p className="text-sm text-slate-400">No visits.</p> : (
          <div className="space-y-2 max-h-[28rem] overflow-y-auto pe-1">
            {chart.visits.map(v => (
              <div key={v.id} className={`rounded-xl border p-3 ${mine(v.facility_id) ? "border-indigo-200 bg-indigo-50/30" : "border-slate-100"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-slate-800">{format(new Date(v.scheduled_at), "d MMM yyyy")}</span>
                  <span className={`text-[11px] rounded-full px-2 py-0.5 ${v.encounter_type === "emergency" ? "bg-rose-100 text-rose-700" : v.encounter_type === "inpatient" ? "bg-sky-100 text-sky-700" : "bg-slate-100 text-slate-600"}`}>
                    {ENCOUNTER[v.encounter_type || "outpatient"]}
                  </span>
                  <FacilityTag name={v.facility_name} type={v.facility_type} mine={mine(v.facility_id)} />
                  <span className="text-xs text-slate-400 ms-auto">Dr. {v.doctor_first_name} {v.doctor_last_name} · {v.specialization}</span>
                </div>
                <div className="text-sm text-slate-600 mt-1">{v.reason}</div>
                {(v.diagnoses.length > 0 || v.medications.length > 0 || v.lab_count > 0) && (
                  <div className="text-xs text-slate-500 mt-1">
                    {v.diagnoses.map((d: any) => `${d.description} (${d.icd_code})`).join("; ")}
                    {v.medications.length > 0 && <> · Rx: {v.medications.join(", ")}</>}
                    {v.lab_count > 0 && <> · {v.lab_count} lab result{v.lab_count !== 1 ? "s" : ""}</>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Section icon={HeartPulse} title="Diagnoses" count={chart.diagnoses.length}>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {chart.diagnoses.length === 0 && <p className="text-sm text-slate-400">None.</p>}
            {chart.diagnoses.map(d => (
              <div key={d.id} className="text-sm">
                <div className="text-slate-800">{d.description} <span className="font-mono text-xs text-slate-400">{d.icd_code}</span></div>
                <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">{d.status} · {format(new Date(d.diagnosed_at), "MMM yyyy")} <FacilityTag name={d.facility_name} type={d.facility_type} mine={mine(d.facility_id)} /></div>
              </div>
            ))}
          </div>
        </Section>
        <Section icon={Pill} title="Medications" count={chart.medications.length}>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {chart.medications.length === 0 && <p className="text-sm text-slate-400">None.</p>}
            {chart.medications.map(m => (
              <div key={m.id} className="text-sm">
                <div className={m.status === "active" ? "text-slate-800" : "text-slate-400"}>{m.name} {m.dosage} <span className="text-xs">· {m.frequency}</span></div>
                <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">{m.status} <FacilityTag name={m.facility_name} type={m.facility_type} mine={mine(m.facility_id)} /></div>
              </div>
            ))}
          </div>
        </Section>
        <Section icon={Syringe} title="Vaccinations" count={chart.vaccinations.length}>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {chart.vaccinations.length === 0 && <p className="text-sm text-slate-400">None.</p>}
            {chart.vaccinations.map(v => (
              <div key={v.id} className="text-sm">
                <div className="text-slate-800">{v.vaccine_name} <span className="text-xs text-slate-400">{v.dose}</span></div>
                <div className="text-xs text-slate-400">{format(new Date(v.administered_at), "d MMM yyyy")}{v.facility_name ? ` · ${v.facility_name}` : ""}</div>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
