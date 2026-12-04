"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, FlaskConical, Pill, AlertCircle, Activity, Plus, ChevronDown, ChevronUp, Download, Sparkles, LineChart as LineChartIcon, X, RefreshCw } from "lucide-react";
import { format } from "date-fns";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from "recharts";

// ─── row shapes (snake_case straight from the API) ────────────────────────────
interface DiagnosisRow { id: string; icd_code: string; description: string; severity: string | null; status: string; diagnosed_at: string; notes: string | null; doctor_first_name: string | null; doctor_last_name: string | null; facility_name?: string | null; }
interface LabRow { id: string; test_name: string; value: string; unit: string | null; reference_range: string | null; status: string | null; tested_at: string; lab_name: string | null; report_url: string | null; }
interface MedicationRow { id: string; name: string; dosage: string; frequency: string; start_date: string; status: string; doctor_first_name: string | null; doctor_last_name: string | null; pending_refills: number; facility_name?: string | null;
  last_refill_status?: "pending" | "approved" | "rejected" | null; last_refill_decided_at?: string | null; last_refill_note?: string | null;
  last_refill_doctor_first_name?: string | null; last_refill_doctor_last_name?: string | null; }
interface AllergyRow { id: string; allergen: string; reaction: string | null; severity: string; }
interface VitalsRow { id: string; recorded_at: string; blood_pressure_systolic: number | null; blood_pressure_diastolic: number | null; heart_rate: number | null; temperature: string | null; oxygen_saturation: string | null; weight: string | null; height: string | null; bmi: string | null; blood_glucose: string | null; }

const statusBadge = (s: string | null) => {
  const m: Record<string, string> = {
    active: "badge-normal", chronic: "bg-blue-100 text-blue-800 rounded-full px-2.5 py-0.5 text-xs font-medium",
    resolved: "bg-slate-100 text-slate-600 rounded-full px-2.5 py-0.5 text-xs font-medium",
    completed: "bg-slate-100 text-slate-600 rounded-full px-2.5 py-0.5 text-xs font-medium",
    stopped: "bg-amber-100 text-amber-800 rounded-full px-2.5 py-0.5 text-xs font-medium",
    high: "badge-high", low: "badge-low", normal: "badge-normal", critical: "badge-critical",
    "life-threatening": "badge-critical", moderate: "badge-high", mild: "badge-low", severe: "badge-critical",
  };
  return m[s ?? ""] || "badge-normal";
};

const labRowColor = (s: string | null) =>
  s === "critical" ? "bg-red-50/70" : s === "high" || s === "low" ? "bg-amber-50/60" : "";

// Chart tokens (single-series charts use the brand green; BP pairs green+blue — CVD-validated)
const CHART = { green: "#1a7a54", blue: "#2563eb", grid: "#f1f5f9", tick: "#94a3b8" };

function TrendArrow({ latest, prev }: { latest: number | null; prev: number | null }) {
  if (latest == null || prev == null || latest === prev)
    return <span className="text-slate-400" title="No change">→</span>;
  return latest > prev
    ? <span className="text-red-500" title="Higher than previous">↑</span>
    : <span className="text-blue-500" title="Lower than previous">↓</span>;
}

function MetricChart({ data, dataKey, name, unit }: { data: Record<string, unknown>[]; dataKey: string; name: string; unit: string }) {
  return (
    <div className="rounded-xl border border-slate-100 p-3">
      <div className="text-xs font-medium text-slate-600 mb-2">{name} <span className="text-slate-400">({unit})</span></div>
      <ResponsiveContainer width="100%" height={140}>
        <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="date" tick={{ fontSize: 10, fill: CHART.tick }} tickLine={false} axisLine={{ stroke: CHART.grid }} />
          <YAxis tick={{ fontSize: 10, fill: CHART.tick }} tickLine={false} axisLine={false} domain={["auto", "auto"]} />
          <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" }} />
          <Line type="monotone" dataKey={dataKey} name={name} stroke={CHART.green} strokeWidth={2} dot={{ r: 3, fill: CHART.green }} activeDot={{ r: 5 }} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function RecordsPage() {
  const [diagnoses, setDiagnoses] = useState<DiagnosisRow[]>([]);
  const [labs, setLabs] = useState<LabRow[]>([]);
  const [meds, setMeds] = useState<MedicationRow[]>([]);
  const [allergies, setAllergies] = useState<AllergyRow[]>([]);
  const [vitals, setVitals] = useState<VitalsRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");

  const [diagFilter, setDiagFilter] = useState("");
  const [medFilter, setMedFilter] = useState("active");
  const [expandedDiag, setExpandedDiag] = useState<string | null>(null);
  const [showAllergyForm, setShowAllergyForm] = useState(false);
  const [allergyForm, setAllergyForm] = useState({ allergen: "", reaction: "", severity: "moderate" });
  const [showVitalsForm, setShowVitalsForm] = useState(false);
  const [vitalsForm, setVitalsForm] = useState({ bloodPressureSystolic: "", bloodPressureDiastolic: "", heartRate: "", temperature: "", oxygenSaturation: "", weight: "", height: "", bloodGlucose: "" });
  const [labChart, setLabChart] = useState<string | null>(null);
  const [explain, setExplain] = useState<{ lab: LabRow; text: string; loading: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(""), 3500); };

  const loadDiagnoses = useCallback(async (status: string) => {
    const res = await fetch(`/api/health-records/diagnoses${status ? `?status=${status}` : ""}`);
    const data = await res.json();
    if (data.success) setDiagnoses(data.data);
  }, []);

  const loadMeds = useCallback(async (status: string) => {
    const res = await fetch(`/api/health-records/medications${status ? `?status=${status}` : ""}`);
    const data = await res.json();
    if (data.success) setMeds(data.data);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [labsRes, allergyRes, vitalsRes] = await Promise.all([
      fetch("/api/health-records/labs").then(r => r.json()),
      fetch("/api/health-records/allergies").then(r => r.json()),
      fetch("/api/health-records/vitals").then(r => r.json()),
      loadDiagnoses(diagFilter),
      loadMeds(medFilter),
    ]);
    if (labsRes.success) setLabs(labsRes.data);
    if (allergyRes.success) setAllergies(allergyRes.data);
    if (vitalsRes.success) setVitals(vitalsRes.data);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);
  useEffect(() => { loadDiagnoses(diagFilter); }, [diagFilter, loadDiagnoses]);
  useEffect(() => { loadMeds(medFilter); }, [medFilter, loadMeds]);

  // ── derived vitals: latest + previous per metric, chart series ──────────────
  const chrono = useMemo(() => [...vitals].reverse(), [vitals]); // oldest → newest
  const vitalsSeries = useMemo(() => chrono.map(v => ({
    date: format(new Date(v.recorded_at), "d MMM"),
    systolic: v.blood_pressure_systolic, diastolic: v.blood_pressure_diastolic,
    heartRate: v.heart_rate,
    temperature: v.temperature ? parseFloat(v.temperature) : null,
    oxygen: v.oxygen_saturation ? parseFloat(v.oxygen_saturation) : null,
    weight: v.weight ? parseFloat(v.weight) : null,
    glucose: v.blood_glucose ? parseFloat(v.blood_glucose) : null,
  })), [chrono]);

  function latestPair(key: keyof VitalsRow): [number | null, number | null] {
    const vals = vitals.map(v => v[key]).filter(x => x !== null && x !== undefined).map(x => parseFloat(String(x)));
    return [vals[0] ?? null, vals[1] ?? null];
  }
  const metrics: { label: string; unit: string; latest: string; l: number | null; p: number | null }[] = useMemo(() => {
    const [sys, sysP] = latestPair("blood_pressure_systolic");
    const [dia] = latestPair("blood_pressure_diastolic");
    const [hr, hrP] = latestPair("heart_rate");
    const [temp, tempP] = latestPair("temperature");
    const [ox, oxP] = latestPair("oxygen_saturation");
    const [wt, wtP] = latestPair("weight");
    const [gl, glP] = latestPair("blood_glucose");
    return [
      { label: "Blood pressure", unit: "mmHg", latest: sys != null && dia != null ? `${sys}/${dia}` : "—", l: sys, p: sysP },
      { label: "Heart rate", unit: "bpm", latest: hr != null ? String(hr) : "—", l: hr, p: hrP },
      { label: "Temperature", unit: "°C", latest: temp != null ? temp.toFixed(1) : "—", l: temp, p: tempP },
      { label: "Oxygen sat.", unit: "%", latest: ox != null ? ox.toFixed(0) : "—", l: ox, p: oxP },
      { label: "Weight", unit: "kg", latest: wt != null ? wt.toFixed(1) : "—", l: wt, p: wtP },
      { label: "Glucose", unit: "mg/dL", latest: gl != null ? gl.toFixed(0) : "—", l: gl, p: glP },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vitals]);

  // Recurring lab tests (>1 result) can be charted
  const labTestCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    labs.forEach(l => { counts[l.test_name] = (counts[l.test_name] || 0) + 1; });
    return counts;
  }, [labs]);
  const labChartData = useMemo(() => {
    if (!labChart) return [];
    return labs
      .filter(l => l.test_name === labChart)
      .map(l => ({ date: format(new Date(l.tested_at), "MMM yy"), value: parseFloat(l.value) }))
      .reverse();
  }, [labChart, labs]);

  // ── actions ─────────────────────────────────────────────────────────────────
  async function addAllergy(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/health-records/allergies", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allergen: allergyForm.allergen, reaction: allergyForm.reaction || undefined, severity: allergyForm.severity }),
    });
    const data = await res.json();
    setBusy(false);
    if (data.success) {
      setAllergies(a => [data.data, ...a]);
      setAllergyForm({ allergen: "", reaction: "", severity: "moderate" });
      setShowAllergyForm(false);
      showToast("Allergy recorded");
    } else showToast(data.error || "Failed to save");
  }

  async function addVitals(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const num = (s: string) => (s.trim() === "" ? undefined : parseFloat(s));
    const res = await fetch("/api/health-records/vitals", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bloodPressureSystolic: num(vitalsForm.bloodPressureSystolic), bloodPressureDiastolic: num(vitalsForm.bloodPressureDiastolic),
        heartRate: num(vitalsForm.heartRate), temperature: num(vitalsForm.temperature),
        oxygenSaturation: num(vitalsForm.oxygenSaturation), weight: num(vitalsForm.weight),
        height: num(vitalsForm.height), bloodGlucose: num(vitalsForm.bloodGlucose),
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (data.success) {
      setVitals(v => [data.data, ...v]);
      setShowVitalsForm(false);
      setVitalsForm({ bloodPressureSystolic: "", bloodPressureDiastolic: "", heartRate: "", temperature: "", oxygenSaturation: "", weight: "", height: "", bloodGlucose: "" });
      showToast(data.data.bmi ? `Reading saved — BMI ${data.data.bmi}` : "Reading saved");
    } else showToast(data.error || "Failed to save");
  }

  async function requestRefill(med: MedicationRow) {
    const res = await fetch("/api/health-records/medications/refill", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ medicationId: med.id }),
    });
    const data = await res.json();
    if (data.success) { showToast(`Refill request for ${med.name} sent to your doctor`); loadMeds(medFilter); }
    else showToast(data.error || "Refill request failed");
  }

  async function explainLab(lab: LabRow) {
    setExplain({ lab, text: "", loading: true });
    const res = await fetch("/api/assistant/explain-lab", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ testName: lab.test_name, value: lab.value, unit: lab.unit || "", referenceRange: lab.reference_range || "", status: lab.status || "" }),
    });
    const data = await res.json();
    setExplain({ lab, text: data.success ? data.data.explanation : (data.error || "Explanation unavailable right now."), loading: false });
  }

  const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-health-400 focus:ring-1 focus:ring-health-400";

  if (loading) return <div className="p-8 text-slate-500 text-sm">Loading your health records…</div>;

  return (
    <div className="p-8 space-y-8">
      {toast && (
        <div className="fixed top-4 end-4 z-50 rounded-xl bg-slate-900 text-white text-sm px-4 py-3 shadow-lg">{toast}</div>
      )}

      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Health records</h1>
          <p className="text-slate-500 text-sm mt-1">Your complete medical history</p>
        </div>
        <button onClick={loadAll} className="btn-secondary text-xs"><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
      </div>

      {/* Allergies banner */}
      <div className="rounded-xl border border-red-200 bg-red-50 p-4">
        <div className="flex items-center gap-2 mb-2">
          <AlertCircle className="w-4 h-4 text-red-600" />
          <span className="text-sm font-semibold text-red-800">Recorded allergies</span>
          <button onClick={() => setShowAllergyForm(s => !s)} className="ms-auto inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline">
            <Plus className="w-3 h-3" /> Add allergy
          </button>
        </div>
        {allergies.length === 0 ? (
          <p className="text-sm text-red-700">No allergies on record.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {allergies.map(a => (
              <span key={a.id} className={`${statusBadge(a.severity)} flex items-center gap-1`}>
                {a.allergen}{a.reaction ? ` — ${a.reaction}` : ""}
              </span>
            ))}
          </div>
        )}
        {showAllergyForm && (
          <form onSubmit={addAllergy} className="mt-3 grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto_auto] gap-2">
            <input required placeholder="Allergen" value={allergyForm.allergen}
              onChange={e => setAllergyForm(f => ({ ...f, allergen: e.target.value }))} className={inputCls} />
            <input placeholder="Reaction" value={allergyForm.reaction}
              onChange={e => setAllergyForm(f => ({ ...f, reaction: e.target.value }))} className={inputCls} />
            <select value={allergyForm.severity} onChange={e => setAllergyForm(f => ({ ...f, severity: e.target.value }))} className={`${inputCls} bg-white`}>
              <option value="mild">Mild</option><option value="moderate">Moderate</option>
              <option value="severe">Severe</option><option value="life-threatening">Life-threatening</option>
            </select>
            <button type="submit" disabled={busy} className="btn-primary py-2">Save</button>
          </form>
        )}
      </div>

      {/* Vital signs */}
      <div className="card">
        <div className="flex items-center gap-2 mb-4">
          <Activity className="w-5 h-5 text-health-600" />
          <h2 className="font-semibold text-slate-900">Vital signs</h2>
          <button onClick={() => setShowVitalsForm(s => !s)} className="ms-auto btn-secondary text-xs py-1.5">
            <Plus className="w-3.5 h-3.5" /> Add reading
          </button>
        </div>

        {showVitalsForm && (
          <form onSubmit={addVitals} className="mb-5 grid grid-cols-2 md:grid-cols-4 gap-3 rounded-xl bg-slate-50 p-4">
            {([
              ["bloodPressureSystolic", "Systolic (mmHg)"], ["bloodPressureDiastolic", "Diastolic (mmHg)"],
              ["heartRate", "Heart rate (bpm)"], ["temperature", "Temp (°C)"],
              ["oxygenSaturation", "O₂ sat (%)"], ["weight", "Weight (kg)"],
              ["height", "Height (cm)"], ["bloodGlucose", "Glucose (mg/dL)"],
            ] as const).map(([key, label]) => (
              <div key={key}>
                <label className="block text-xs text-slate-500 mb-1">{label}</label>
                <input type="number" step="any" value={vitalsForm[key]}
                  onChange={e => setVitalsForm(f => ({ ...f, [key]: e.target.value }))} className={inputCls} />
              </div>
            ))}
            <div className="col-span-2 md:col-span-4">
              <button type="submit" disabled={busy} className="btn-primary text-sm">{busy ? "Saving…" : "Save reading"}</button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-5">
          {metrics.map(m => (
            <div key={m.label} className="rounded-xl border border-slate-100 p-3">
              <div className="text-xs text-slate-500">{m.label}</div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="text-lg font-bold text-slate-900">{m.latest}</span>
                <span className="text-xs text-slate-400">{m.unit}</span>
                <TrendArrow latest={m.l} prev={m.p} />
              </div>
            </div>
          ))}
        </div>

        {vitals.length >= 2 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {/* Blood pressure: two series → legend + validated green/blue pair */}
            <div className="rounded-xl border border-slate-100 p-3">
              <div className="text-xs font-medium text-slate-600 mb-2">Blood pressure <span className="text-slate-400">(mmHg)</span></div>
              <ResponsiveContainer width="100%" height={140}>
                <LineChart data={vitalsSeries} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                  <CartesianGrid stroke={CHART.grid} vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: CHART.tick }} tickLine={false} axisLine={{ stroke: CHART.grid }} />
                  <YAxis tick={{ fontSize: 10, fill: CHART.tick }} tickLine={false} axisLine={false} domain={["auto", "auto"]} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="systolic" name="Systolic" stroke={CHART.green} strokeWidth={2} dot={{ r: 3, fill: CHART.green }} activeDot={{ r: 5 }} connectNulls />
                  <Line type="monotone" dataKey="diastolic" name="Diastolic" stroke={CHART.blue} strokeWidth={2} dot={{ r: 3, fill: CHART.blue }} activeDot={{ r: 5 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <MetricChart data={vitalsSeries} dataKey="heartRate" name="Heart rate" unit="bpm" />
            <MetricChart data={vitalsSeries} dataKey="glucose" name="Blood glucose" unit="mg/dL" />
            <MetricChart data={vitalsSeries} dataKey="weight" name="Weight" unit="kg" />
            <MetricChart data={vitalsSeries} dataKey="oxygen" name="Oxygen saturation" unit="%" />
            <MetricChart data={vitalsSeries} dataKey="temperature" name="Temperature" unit="°C" />
          </div>
        )}
      </div>

      {/* Diagnoses */}
      <div className="card">
        <div className="flex items-center gap-2 mb-4">
          <FileText className="w-5 h-5 text-health-600" />
          <h2 className="font-semibold text-slate-900">Diagnoses</h2>
          <div className="ms-auto flex gap-1">
            {["", "active", "chronic", "resolved"].map(s => (
              <button key={s} onClick={() => setDiagFilter(s)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${diagFilter === s ? "bg-health-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                {s === "" ? "All" : s[0].toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>
        </div>
        {diagnoses.length === 0 ? <p className="text-sm text-slate-500">No diagnoses found.</p> : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="text-start py-2 text-slate-500 font-medium">ICD code</th>
                <th className="text-start py-2 text-slate-500 font-medium">Condition</th>
                <th className="text-start py-2 text-slate-500 font-medium">Severity</th>
                <th className="text-start py-2 text-slate-500 font-medium">Status</th>
                <th className="text-start py-2 text-slate-500 font-medium">Diagnosed</th>
                <th className="text-start py-2 text-slate-500 font-medium">Doctor</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {diagnoses.map(d => (
                <>
                  <tr key={d.id} className="border-b border-slate-50 hover:bg-slate-50 cursor-pointer"
                    onClick={() => setExpandedDiag(e => (e === d.id ? null : d.id))}>
                    <td className="py-3 font-mono text-xs text-slate-500">{d.icd_code}</td>
                    <td className="py-3 font-medium text-slate-900">{d.description}</td>
                    <td className="py-3">{d.severity ? <span className={statusBadge(d.severity)}>{d.severity}</span> : "—"}</td>
                    <td className="py-3"><span className={statusBadge(d.status)}>{d.status}</span></td>
                    <td className="py-3 text-slate-500">{format(new Date(d.diagnosed_at), "d MMM yyyy")}</td>
                    <td className="py-3 text-slate-500">
                      {d.doctor_first_name ? `Dr. ${d.doctor_first_name} ${d.doctor_last_name}` : "—"}
                      {d.facility_name && <div className="text-xs text-slate-400">{d.facility_name}</div>}
                    </td>
                    <td className="py-3 text-slate-400">{expandedDiag === d.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}</td>
                  </tr>
                  {expandedDiag === d.id && (
                    <tr key={`${d.id}-notes`} className="bg-slate-50/60">
                      <td colSpan={7} className="px-4 py-3 text-sm text-slate-600">
                        <span className="font-medium text-slate-700">Notes: </span>{d.notes || "No additional notes for this diagnosis."}
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Lab results */}
      <div className="card">
        <div className="flex items-center gap-2 mb-4">
          <FlaskConical className="w-5 h-5 text-health-600" />
          <h2 className="font-semibold text-slate-900">Lab results</h2>
          {labs[0] && <span className="ms-auto text-xs text-slate-400">Last updated: {format(new Date(labs[0].tested_at), "d MMM yyyy")}</span>}
        </div>

        {labChart && (
          <div className="mb-4 rounded-xl border border-slate-100 p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-medium text-slate-700">{labChart} over time</div>
              <button onClick={() => setLabChart(null)} className="text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
            </div>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={labChartData} margin={{ top: 4, right: 8, bottom: 0, left: -12 }}>
                <CartesianGrid stroke={CHART.grid} vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: CHART.tick }} tickLine={false} axisLine={{ stroke: CHART.grid }} />
                <YAxis tick={{ fontSize: 11, fill: CHART.tick }} tickLine={false} axisLine={false} domain={["auto", "auto"]} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" }} />
                <Line type="monotone" dataKey="value" name={labChart} stroke={CHART.green} strokeWidth={2} dot={{ r: 3.5, fill: CHART.green }} activeDot={{ r: 5.5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {labs.length === 0 ? <p className="text-sm text-slate-500">No lab results yet.</p> : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="text-start py-2 text-slate-500 font-medium">Test</th>
                <th className="text-start py-2 text-slate-500 font-medium">Result</th>
                <th className="text-start py-2 text-slate-500 font-medium">Reference</th>
                <th className="text-start py-2 text-slate-500 font-medium">Status</th>
                <th className="text-start py-2 text-slate-500 font-medium">Date</th>
                <th className="text-start py-2 text-slate-500 font-medium">Lab</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {labs.map(l => (
                <tr key={l.id} className={`border-b border-slate-50 hover:bg-slate-50 ${labRowColor(l.status)}`}>
                  <td className="py-3 font-medium text-slate-900">{l.test_name}</td>
                  <td className="py-3 text-slate-700">{l.value} <span className="text-slate-400 text-xs">{l.unit}</span></td>
                  <td className="py-3 text-slate-400 text-xs">{l.reference_range}</td>
                  <td className="py-3"><span className={statusBadge(l.status)}>{l.status}</span></td>
                  <td className="py-3 text-slate-500">{format(new Date(l.tested_at), "d MMM yyyy")}</td>
                  <td className="py-3 text-slate-500 text-xs">{l.lab_name}</td>
                  <td className="py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      {labTestCounts[l.test_name] > 1 && (
                        <button title="Show trend chart" onClick={() => setLabChart(l.test_name)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-health-50 hover:text-health-700">
                          <LineChartIcon className="w-4 h-4" />
                        </button>
                      )}
                      <button title="Explain this result" onClick={() => explainLab(l)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-health-50 hover:text-health-700">
                        <Sparkles className="w-4 h-4" />
                      </button>
                      {l.report_url && (
                        <a title="Download report" href={l.report_url} target="_blank" rel="noreferrer"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-health-50 hover:text-health-700">
                          <Download className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Medications */}
      <div className="card">
        <div className="flex items-center gap-2 mb-4">
          <Pill className="w-5 h-5 text-health-600" />
          <h2 className="font-semibold text-slate-900">Medications</h2>
          <div className="ms-auto flex gap-1">
            {["active", "completed", "stopped", ""].map(s => (
              <button key={s} onClick={() => setMedFilter(s)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${medFilter === s ? "bg-health-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                {s === "" ? "All" : s[0].toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>
        </div>
        {meds.length === 0 ? <p className="text-sm text-slate-500">No medications found for this filter.</p> : (
          <div className="space-y-3">
            {meds.map(m => (
              <div key={m.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                <div>
                  <div className="font-medium text-slate-900">{m.name} <span className="text-slate-400 text-sm">{m.dosage}</span></div>
                  <div className="text-xs text-slate-500">
                    {m.frequency} · since {format(new Date(m.start_date), "d MMM yyyy")}
                    {m.doctor_first_name ? ` · prescribed by Dr. ${m.doctor_first_name} ${m.doctor_last_name}` : ""}
                    {m.facility_name ? ` · ${m.facility_name}` : ""}
                  </div>
                  {m.last_refill_status && m.last_refill_status !== "pending" && m.last_refill_decided_at && (
                    <div className={`text-xs mt-1 ${m.last_refill_status === "approved" ? "text-emerald-700" : "text-red-600"}`}>
                      Refill {m.last_refill_status === "approved" ? "approved" : "not approved"}
                      {m.last_refill_doctor_first_name ? ` by Dr. ${m.last_refill_doctor_first_name} ${m.last_refill_doctor_last_name}` : ""}
                      {` on ${format(new Date(m.last_refill_decided_at), "d MMM yyyy")}`}
                      {m.last_refill_note ? ` · "${m.last_refill_note}"` : ""}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className={statusBadge(m.status)}>{m.status}</span>
                  {m.status === "active" && (
                    m.pending_refills > 0
                      ? <span className="text-xs text-amber-600 bg-amber-50 rounded-full px-2 py-0.5">Refill pending · waiting for doctor</span>
                      : <button onClick={() => requestRefill(m)} className="btn-secondary text-xs py-1.5">Request refill</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Explain-lab modal */}
      {explain && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setExplain(null)}>
          <div className="card max-w-lg w-full max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="w-5 h-5 text-health-600" />
              <h3 className="font-semibold text-slate-900">{explain.lab.test_name}: {explain.lab.value} {explain.lab.unit}</h3>
              <button onClick={() => setExplain(null)} className="ms-auto text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
            </div>
            {explain.loading
              ? <p className="text-sm text-slate-500 animate-pulse">Analyzing your result…</p>
              : <p className="text-sm text-slate-700 whitespace-pre-wrap">{explain.text}</p>}
            <p className="mt-4 text-xs text-slate-400">AI-generated explanation for education only — always discuss results with your doctor.</p>
          </div>
        </div>
      )}
    </div>
  );
}
