"use client";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { FileText, FileBadge, Syringe, BedDouble } from "lucide-react";

type Kind = "" | "discharge" | "report" | "vaccine";

const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const today = () => new Date().toISOString().slice(0, 10);

const VACCINES = ["BCG", "Hepatitis B", "OPV (polio, oral)", "IPV (polio, injectable)", "Pentavalent (DTP-HepB-Hib)", "Hexavalent (DTP-HepB-Hib-IPV)",
  "Rotavirus", "Pneumococcal conjugate (PCV)", "Measles", "MMR", "DTP booster", "Td (tetanus-diphtheria)", "HPV", "Influenza (seasonal)", "COVID-19", "Rabies", "Typhoid"];

function L({ t, children, wide }: { t: string; children: React.ReactNode; wide?: boolean }) {
  return <label className={`block text-xs font-medium text-slate-600 ${wide ? "sm:col-span-2" : ""}`}>{t}<div className="mt-1">{children}</div></label>;
}

/**
 * Doctor chart: write the clinical documents e-Nabız receives from hospital
 * systems: discharge summaries (epicrisis), medical reports, vaccinations.
 */
export default function ClinicalDocForms({ patientId, visits, viewerFacilityId, onSaved }: {
  patientId: string; visits: any[]; viewerFacilityId: string | null; onSaved: () => void;
}) {
  const [kind, setKind] = useState<Kind>("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");

  const visitsHere = useMemo(() => visits.filter((v) => v.facility_id && v.facility_id === viewerFacilityId && new Date(v.scheduled_at) <= new Date()), [visits, viewerFacilityId]);
  const [ds, setDs] = useState({ appointmentId: "", admittedAt: nowLocal(), dischargedAt: nowLocal(), department: "", admissionReason: "", finalDiagnosis: "",
    hospitalCourse: "", procedures: "", dischargeMedications: "", followUp: "", conditionAtDischarge: "Improved" });
  const [mr, setMr] = useState({ reportType: "sick_leave", appointmentId: "", startDate: today(), endDate: today(), details: "", title: "" });
  const [vx, setVx] = useState({ vaccineName: "", dose: "", administeredAt: nowLocal(), batchNumber: "", nextDueDate: "", appointmentId: "" });

  function pickVisit(id: string) {
    const v = visitsHere.find((x) => x.id === id);
    setDs((d) => ({ ...d, appointmentId: id, ...(v ? { admittedAt: format(new Date(v.scheduled_at), "yyyy-MM-dd'T'HH:mm"), admissionReason: d.admissionReason || v.reason || "",
      finalDiagnosis: d.finalDiagnosis || (v.diagnoses || []).map((x: any) => `${x.description} (${x.icd_code})`).join("; ") } : {}) }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(""); setDone("");
    const [url, body] =
      kind === "discharge" ? ["discharge-summaries", { ...ds, admittedAt: new Date(ds.admittedAt).toISOString(), dischargedAt: new Date(ds.dischargedAt).toISOString() }] :
      kind === "report" ? ["medical-reports", mr.reportType === "sick_leave" ? mr : { ...mr, startDate: "", endDate: "" }] :
      ["vaccinations", { ...vx, administeredAt: new Date(vx.administeredAt).toISOString() }];
    const d = await fetch(`/api/doctor/patients/${patientId}/${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then((r) => r.json()).catch(() => ({ success: false, error: "Network error" }));
    setBusy(false);
    if (!d.success) { setErr(d.fields ? Object.entries(d.fields).map(([k, v]) => `${k}: ${v}`).join(" · ") : d.error); return; }
    setDone(`${d.message}. The patient has been notified and it is now part of their national record.`);
    setKind("");
    onSaved();
  }

  const input = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-400";

  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><FileText className="w-5 h-5 text-indigo-600" /><h2 className="font-semibold text-slate-900 text-sm">Write a clinical document</h2></div>
        <div className="flex flex-wrap gap-2">
          {([["discharge", BedDouble, "Discharge summary"], ["report", FileBadge, "Medical report"], ["vaccine", Syringe, "Vaccination"]] as const).map(([k, Icon, label]) => (
            <button key={k} type="button" onClick={() => { setKind(kind === k ? "" : k); setErr(""); setDone(""); }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${kind === k ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>
      {done && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{done}</p>}

      {kind && (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
          {kind === "discharge" && (<>
            <L t="Admission (visit at your hospital)" wide>
              <select required className={input} value={ds.appointmentId} onChange={(e) => pickVisit(e.target.value)}>
                <option value="">Choose the visit…</option>
                {visitsHere.map((v) => <option key={v.id} value={v.id}>{format(new Date(v.scheduled_at), "d MMM yyyy HH:mm")} · {v.encounter_type} · {v.reason}</option>)}
              </select>
              {visitsHere.length === 0 && <span className="mt-1 block text-[11px] text-amber-700">This patient has no past visit at your hospital to attach a discharge summary to.</span>}
            </L>
            <L t="Admitted"><input type="datetime-local" required className={input} value={ds.admittedAt} onChange={(e) => setDs({ ...ds, admittedAt: e.target.value })} /></L>
            <L t="Discharged"><input type="datetime-local" required className={input} value={ds.dischargedAt} onChange={(e) => setDs({ ...ds, dischargedAt: e.target.value })} /></L>
            <L t="Department"><input className={input} value={ds.department} onChange={(e) => setDs({ ...ds, department: e.target.value })} placeholder="e.g. Internal Medicine ward" /></L>
            <L t="Condition at discharge">
              <select className={input} value={ds.conditionAtDischarge} onChange={(e) => setDs({ ...ds, conditionAtDischarge: e.target.value })}>
                {["Recovered", "Improved", "Stable", "Unchanged", "Transferred", "Left against medical advice", "Deceased"].map((c) => <option key={c}>{c}</option>)}
              </select>
            </L>
            <L t="Reason for admission" wide><textarea required rows={2} className={input} value={ds.admissionReason} onChange={(e) => setDs({ ...ds, admissionReason: e.target.value })} /></L>
            <L t="Final diagnosis (with ICD-10 codes)" wide><textarea required rows={2} className={input} value={ds.finalDiagnosis} onChange={(e) => setDs({ ...ds, finalDiagnosis: e.target.value })} /></L>
            <L t="Hospital course" wide><textarea rows={3} className={input} value={ds.hospitalCourse} onChange={(e) => setDs({ ...ds, hospitalCourse: e.target.value })} /></L>
            <L t="Procedures"><textarea rows={2} className={input} value={ds.procedures} onChange={(e) => setDs({ ...ds, procedures: e.target.value })} /></L>
            <L t="Medications on discharge"><textarea rows={2} className={input} value={ds.dischargeMedications} onChange={(e) => setDs({ ...ds, dischargeMedications: e.target.value })} /></L>
            <L t="Follow-up" wide><textarea rows={2} className={input} value={ds.followUp} onChange={(e) => setDs({ ...ds, followUp: e.target.value })} placeholder="e.g. Review at the home PHC within 7 days; repeat creatinine in 2 weeks" /></L>
          </>)}

          {kind === "report" && (<>
            <L t="Type of report">
              <select className={input} value={mr.reportType} onChange={(e) => setMr({ ...mr, reportType: e.target.value })}>
                <option value="sick_leave">Sick leave</option><option value="fitness">Fitness certificate</option>
                <option value="driving_licence">Driving licence</option><option value="disability">Disability report</option><option value="hajj">Hajj / Umrah fitness</option>
              </select>
            </L>
            <L t="Related visit (optional)">
              <select className={input} value={mr.appointmentId} onChange={(e) => setMr({ ...mr, appointmentId: e.target.value })}>
                <option value="">None</option>
                {visits.filter((v) => new Date(v.scheduled_at) <= new Date()).slice(0, 15).map((v) => <option key={v.id} value={v.id}>{format(new Date(v.scheduled_at), "d MMM yyyy")} · {v.facility_name ?? ""} · {v.reason}</option>)}
              </select>
            </L>
            {mr.reportType === "sick_leave" && (<>
              <L t="From"><input type="date" required className={input} value={mr.startDate} onChange={(e) => setMr({ ...mr, startDate: e.target.value })} /></L>
              <L t="To (inclusive)"><input type="date" required className={input} value={mr.endDate} onChange={(e) => setMr({ ...mr, endDate: e.target.value })} /></L>
            </>)}
            <L t="Title (optional)" wide><input className={input} value={mr.title} onChange={(e) => setMr({ ...mr, title: e.target.value })} placeholder="Filled in for you if left empty" /></L>
            <L t="Findings and decision" wide><textarea required rows={3} className={input} value={mr.details} onChange={(e) => setMr({ ...mr, details: e.target.value })}
              placeholder={mr.reportType === "sick_leave" ? "Diagnosis and why the patient can't work for this period" : "Examination findings and the decision (fit / not fit, restrictions)"} /></L>
          </>)}

          {kind === "vaccine" && (<>
            <L t="Vaccine"><input required list="vaccine-names" className={input} value={vx.vaccineName} onChange={(e) => setVx({ ...vx, vaccineName: e.target.value })} />
              <datalist id="vaccine-names">{VACCINES.map((v) => <option key={v} value={v} />)}</datalist></L>
            <L t="Dose"><input className={input} value={vx.dose} onChange={(e) => setVx({ ...vx, dose: e.target.value })} placeholder="e.g. Dose 2, Booster" /></L>
            <L t="Given at"><input type="datetime-local" required className={input} value={vx.administeredAt} onChange={(e) => setVx({ ...vx, administeredAt: e.target.value })} /></L>
            <L t="Batch / lot number"><input className={input} value={vx.batchNumber} onChange={(e) => setVx({ ...vx, batchNumber: e.target.value })} /></L>
            <L t="Next dose due (optional)"><input type="date" className={input} value={vx.nextDueDate} onChange={(e) => setVx({ ...vx, nextDueDate: e.target.value })} /></L>
          </>)}

          {err && <p className="sm:col-span-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setKind("")}>Cancel</button>
            <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save to national record"}</button>
          </div>
        </form>
      )}
    </div>
  );
}
