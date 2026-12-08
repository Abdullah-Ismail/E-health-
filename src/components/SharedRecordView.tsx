// Read-only view of a shared part of a record (used by /share/<token> and /share/r/<id>).
import { ShieldCheck, Clock } from "lucide-react";
import { fmtDate, Field, FacilityTag, Pill } from "@/components/portal-ui";
import { SHARE_CATEGORY_LABELS, type SharedRecord, type ShareCategory } from "@/lib/sharing";

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="card break-inside-avoid">
      <h2 className="font-semibold text-slate-900">{title} <span className="text-sm font-normal text-slate-400">({count})</span></h2>
      <div className="mt-3">{count === 0 ? <p className="text-sm text-slate-500">Nothing in this period.</p> : children}</div>
    </section>
  );
}

export default function SharedRecordView({ patient, share, record }: {
  patient: { name: string; age: number; gender: string; bloodType: string | null };
  share: { categories: ShareCategory[]; data_from: string | null; data_to: string | null; expires_at: string | null };
  record: SharedRecord;
}) {
  const r = record;
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6 lg:p-8">
      <div className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs uppercase tracking-wide text-slate-400">Shared health record</div>
            <h1 className="text-xl font-bold text-slate-900">{patient.name}</h1>
            <div className="text-sm text-slate-500">{patient.age} years · {patient.gender}{patient.bloodType ? ` · blood type ${patient.bloodType}` : ""}</div>
          </div>
          <div className="flex flex-col items-end gap-1 text-xs text-slate-500">
            <div className="inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-health-600" /> Shared by the patient</div>
            <div className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {share.expires_at ? `Open until ${fmtDate(share.expires_at, "d MMM yyyy, HH:mm")}` : "Open until the patient stops it"}</div>
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-600">
          {share.categories.map((c) => SHARE_CATEGORY_LABELS[c]).join(", ")}
          {share.data_from || share.data_to ? ` · from ${share.data_from ? fmtDate(share.data_from) : "the start"} to ${share.data_to ? fmtDate(share.data_to) : "today"}` : " · all dates"}
        </p>
        <p className="mt-2 text-xs text-slate-400">The patient can see that this page was opened. Do not copy it into other systems without their consent.</p>
      </div>

      {r.allergies && <Section title="Allergies" count={r.allergies.length}>
        <ul className="space-y-1 text-sm">{r.allergies.map((a, i) => <li key={i}><b>{a.allergen}</b>{a.severity ? <> · <Pill tone={a.severity === "mild" ? "amber" : "red"}>{a.severity}</Pill></> : null}{a.reaction ? ` · ${a.reaction}` : ""}</li>)}</ul>
      </Section>}
      {r.medications && <Section title="Medicines" count={r.medications.length}>
        <ul className="space-y-1 text-sm">{r.medications.map((m, i) => <li key={i}><b>{m.name}</b> {m.dosage}, {m.frequency} · since {fmtDate(m.start_date)}{m.status !== "active" ? ` · ${m.status}` : ""}</li>)}</ul>
      </Section>}
      {r.diagnoses && <Section title="Diagnoses" count={r.diagnoses.length}>
        <ul className="space-y-1 text-sm">{r.diagnoses.map((d) => <li key={d.id}><span className="font-mono text-xs text-slate-500">{d.icd_code}</span> <b>{d.description}</b> · {d.status} · {fmtDate(d.diagnosed_at)}</li>)}</ul>
      </Section>}
      {r.visits && <Section title="Visits" count={r.visits.length}>
        <ul className="divide-y divide-slate-100 text-sm">{r.visits.map((v) => (
          <li key={v.id} className="py-2">
            <div className="flex flex-wrap items-center gap-2"><b>{fmtDate(v.scheduled_at)}</b> · {v.department} · Dr. {v.doctor_name} <FacilityTag name={v.facility_name} /></div>
            <div className="text-slate-600">{v.reason}</div>
            {v.diagnoses.length > 0 && <div className="text-xs text-slate-500">Diagnoses: {v.diagnoses.map((d) => d.description).join(", ")}</div>}
          </li>))}</ul>
      </Section>}
      {r.tests && <Section title="Test results" count={r.tests.length}>
        <table className="w-full text-sm"><thead><tr className="text-start text-xs text-slate-400"><th className="text-start">Date</th><th className="text-start">Test</th><th className="text-start">Result</th><th className="text-start">Reference</th></tr></thead>
          <tbody>{r.tests.map((l) => <tr key={l.id} className="border-t border-slate-100"><td className="py-1">{fmtDate(l.tested_at)}</td><td>{l.test_name}</td><td className={l.status && l.status !== "normal" ? "font-semibold text-red-700" : ""}>{l.value} {l.unit}</td><td className="text-slate-500">{l.reference_range}</td></tr>)}</tbody></table>
      </Section>}
      {r.prescriptions && <Section title="Prescriptions" count={r.prescriptions.length}>
        <ul className="divide-y divide-slate-100 text-sm">{r.prescriptions.map((p) => (
          <li key={p.id} className="py-2"><b>{fmtDate(p.issued_at)}</b>{p.doctor_name ? ` · Dr. ${p.doctor_name}` : ""} · {p.status}
            <div className="text-slate-600">{p.items.map((m) => `${m.name} ${m.dosage}, ${m.frequency}`).join("; ")}</div></li>))}</ul>
      </Section>}
      {r.vaccinations && <Section title="Vaccinations" count={r.vaccinations.length}>
        <ul className="space-y-1 text-sm">{r.vaccinations.map((v, i) => <li key={i}><b>{v.vaccine_name}</b>{v.dose ? ` (${v.dose})` : ""} · {fmtDate(v.administered_at)}{v.location ? ` · ${v.location}` : ""}</li>)}</ul>
      </Section>}
      {r.reports && <Section title="Medical reports" count={r.reports.length}>
        <ul className="space-y-2 text-sm">{r.reports.map((m) => <li key={m.id}><b>{m.title}</b> · {fmtDate(m.issued_at)}{m.days ? ` · ${m.days} days` : ""}{m.details ? <div className="text-slate-600">{m.details}</div> : null}</li>)}</ul>
      </Section>}
      {r.radiology && <Section title="Radiology" count={r.radiology.length}>
        <ul className="space-y-2 text-sm">{r.radiology.map((i) => <li key={i.id}><b>{i.study_name}</b> ({i.modality}) · {fmtDate(i.performed_at)}<Field label="Impression">{i.impression}</Field></li>)}</ul>
      </Section>}
      {r.pathology && <Section title="Pathology" count={r.pathology.length}>
        <ul className="space-y-2 text-sm">{r.pathology.map((p) => <li key={p.id}><b>{p.specimen}</b> · {fmtDate(p.collected_at)}<Field label="Diagnosis">{p.diagnosis}</Field></li>)}</ul>
      </Section>}
      {r.epicrisis && <Section title="Discharge summaries" count={r.epicrisis.length}>
        <ul className="space-y-3 text-sm">{r.epicrisis.map((e) => <li key={e.id}><b>{fmtDate(e.admitted_at)} to {fmtDate(e.discharged_at)}</b>{e.facility_name ? ` · ${e.facility_name}` : ""}
          <Field label="Final diagnosis">{e.final_diagnosis}</Field><Field label="Discharge medicines">{e.discharge_medications}</Field><Field label="Follow-up">{e.follow_up}</Field></li>)}</ul>
      </Section>}
      {r.screening && <Section title="Screening" count={r.screening.length}>
        <ul className="space-y-1 text-sm">{r.screening.map((s) => <li key={s.id}><b>{s.test_name}</b> · {fmtDate(s.performed_at)} · {s.result}{s.result_text ? ` · ${s.result_text}` : ""}</li>)}</ul>
      </Section>}
      <p className="pb-6 text-center text-xs text-slate-400">eHealth national health record</p>
    </div>
  );
}
