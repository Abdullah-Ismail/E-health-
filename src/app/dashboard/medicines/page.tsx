"use client";
import { useEffect, useState } from "react";
import { Pill as PillIcon, AlarmClock, Plus, Trash2, Check, AlertCircle, Pause, Play } from "lucide-react";
import { PageHeader, Pill, fmtDate, EmptyState } from "@/components/portal-ui";

type Tab = "reminders" | "side-effects" | "medicines";
interface Reminder { id: string; medicine: string; dose: string | null; times: string[]; start_date: string; end_date: string | null; active: boolean }
interface SideEffect { id: string; medicine: string; effect: string; severity: "mild" | "moderate" | "severe"; started_on: string; ended_on: string | null; note: string | null }
interface Med { id: string; name: string; dosage: string; frequency: string; start_date: string; end_date: string | null; notes: string | null }
interface Dose { reminderId: string; medicine: string; dose: string | null; time: string; taken: boolean }

const today = () => new Date().toISOString().slice(0, 10);
async function api(path: string, method = "GET", body?: object) {
  return fetch(path, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json());
}
const errText = (d: { error?: string; fields?: Record<string, string> }) => (d.fields ? Object.entries(d.fields).map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join(" · ") : d.error ?? "Could not save");

/** My medicines (e-Nabız prescription tabs): reminders with today's doses, a side-effect diary, medicines I take that no doctor entered. */
export default function MyMedicinesPage() {
  const [tab, setTab] = useState<Tab>("reminders");
  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={PillIcon} title="My medicines" subtitle="Reminders, a diary of side effects, and medicines you take that are not in your prescriptions" />
      <div className="mb-5 flex flex-wrap gap-2" role="tablist">
        {([["reminders", "Reminders"], ["side-effects", "Side-effect diary"], ["medicines", "Medicines I take"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded-full border px-3.5 py-1.5 text-sm ${tab === k ? "border-health-600 bg-health-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-health-200"}`}>{l}</button>
        ))}
      </div>
      {tab === "reminders" ? <Reminders /> : tab === "side-effects" ? <SideEffects /> : <SelfMedicines />}
    </div>
  );
}

function Reminders() {
  const [items, setItems] = useState<Reminder[] | null>(null);
  const [doses, setDoses] = useState<Dose[]>([]);
  const [f, setF] = useState({ medicine: "", dose: "", times: ["08:00"], end_date: "" });
  const [msg, setMsg] = useState("");
  const load = () => { api("/api/self/reminders").then((d) => d.success && setItems(d.data)); api("/api/self/doses").then((d) => d.success && setDoses(d.data)); };
  useEffect(load, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const d = await api("/api/self/reminders", "POST", { medicine: f.medicine, dose: f.dose, times: f.times, end_date: f.end_date || null });
    if (d.success) { setItems(d.data.items); setF({ medicine: "", dose: "", times: ["08:00"], end_date: "" }); setMsg(""); load(); } else setMsg(errText(d));
  }
  async function toggleDose(x: Dose) {
    const d = await api("/api/self/doses", "POST", { reminderId: x.reminderId, time: x.time, taken: !x.taken });
    if (d.success) setDoses(d.data);
  }
  async function setActive(r: Reminder) { const d = await api(`/api/self/reminders/${r.id}`, "PATCH", { active: !r.active }); if (d.success) { setItems(d.data.items); load(); } }
  async function remove(id: string) { const d = await api(`/api/self/reminders/${id}`, "DELETE"); if (d.success) { setItems(d.data.items); load(); } }

  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="font-semibold text-slate-900">Today</h2>
        {doses.length === 0 ? <p className="mt-1 text-sm text-slate-500">No doses planned today.</p> : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {doses.map((x) => (
              <li key={x.reminderId + x.time}>
                <button onClick={() => toggleDose(x)} className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-start text-sm ${x.taken ? "border-health-200 bg-health-50" : "border-slate-200"}`}>
                  <span className={`grid h-6 w-6 place-items-center rounded-full border ${x.taken ? "border-health-600 bg-health-600 text-white" : "border-slate-300"}`}>{x.taken && <Check className="w-3.5 h-3.5" />}</span>
                  <span className="font-mono text-slate-500">{x.time}</span>
                  <span className={`min-w-0 flex-1 truncate ${x.taken ? "text-slate-500 line-through" : "text-slate-900"}`}>{x.medicine}{x.dose ? ` · ${x.dose}` : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={add} className="card space-y-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900"><AlarmClock className="w-4 h-4 text-health-600" /> Add a reminder</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2"><label className="label" htmlFor="r-med">Medicine</label><input id="r-med" className="input" required maxLength={200} value={f.medicine} onChange={(e) => setF({ ...f, medicine: e.target.value })} /></div>
          <div><label className="label" htmlFor="r-dose">Dose (optional)</label><input id="r-dose" className="input" maxLength={100} placeholder="1 tablet" value={f.dose} onChange={(e) => setF({ ...f, dose: e.target.value })} /></div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {f.times.map((t, i) => (
            <div key={i}><label className="label" htmlFor={`r-t${i}`}>Time {i + 1}</label>
              <div className="flex gap-1"><input id={`r-t${i}`} type="time" className="input w-32" required value={t} onChange={(e) => setF({ ...f, times: f.times.map((x, j) => (j === i ? e.target.value : x)) })} />
                {f.times.length > 1 && <button type="button" className="text-slate-400 hover:text-red-600" aria-label="Remove time" onClick={() => setF({ ...f, times: f.times.filter((_, j) => j !== i) })}><Trash2 className="w-4 h-4" /></button>}</div></div>
          ))}
          {f.times.length < 8 && <button type="button" className="btn-secondary text-xs" onClick={() => setF({ ...f, times: [...f.times, "20:00"] })}><Plus className="w-3.5 h-3.5" /> Add a time</button>}
          <div><label className="label" htmlFor="r-end">Until (optional)</label><input id="r-end" type="date" className="input" min={today()} value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} /></div>
        </div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <button className="btn-primary">Save reminder</button>
        <p className="text-xs text-slate-400">Reminders show here and on your home page. Phone notifications come with the mobile app.</p>
      </form>

      <section className="card">
        <h2 className="font-semibold text-slate-900">My reminders</h2>
        {!items ? <p className="text-sm text-slate-500">Loading…</p> : items.length === 0 ? <p className="mt-1 text-sm text-slate-500">None yet.</p> : (
          <ul className="mt-2 divide-y divide-slate-100">
            {items.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1"><b className={r.active ? "" : "text-slate-400"}>{r.medicine}</b>{r.dose ? ` · ${r.dose}` : ""} · {r.times.join(", ")}{r.end_date ? ` · until ${fmtDate(r.end_date)}` : ""}{!r.active && <> · <Pill>Paused</Pill></>}</span>
                <button className="text-slate-500 hover:text-slate-800" onClick={() => setActive(r)} aria-label={r.active ? "Pause" : "Resume"}>{r.active ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}</button>
                <button className="text-slate-400 hover:text-red-600" onClick={() => remove(r.id)} aria-label="Delete"><Trash2 className="w-4 h-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function SideEffects() {
  const [items, setItems] = useState<SideEffect[] | null>(null);
  const [f, setF] = useState({ medicine: "", effect: "", severity: "mild", started_on: today(), ended_on: "", note: "" });
  const [msg, setMsg] = useState("");
  const [reports, setReports] = useState<{ side_effect_id: string; reference: string }[]>([]);
  const loadReports = () => api("/api/adr-reports").then((d) => d.success && setReports(d.data));
  useEffect(() => { api("/api/self/side-effects").then((d) => d.success && setItems(d.data)); loadReports(); }, []);
  async function report(s: SideEffect) {
    const serious = s.severity === "severe" && window.confirm("Did it need a hospital stay or put your life at risk? Press OK for yes, Cancel for no.");
    const d = await api("/api/adr-reports", "POST", { sideEffectId: s.id, serious, outcome: s.ended_on ? "recovered" : "not_recovered" });
    if (d.success) loadReports(); else setMsg(d.error);
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const d = await api("/api/self/side-effects", "POST", { ...f, ended_on: f.ended_on || null, note: f.note || null });
    if (d.success) { setItems(d.data.items); setF({ ...f, effect: "", note: "", ended_on: "" }); setMsg(""); } else setMsg(errText(d));
  }
  async function remove(id: string) { const d = await api(`/api/self/side-effects/${id}`, "DELETE"); if (d.success) setItems(d.data.items); }
  const tone = { mild: "amber", moderate: "amber", severe: "red" } as const;
  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><AlertCircle className="mt-0.5 w-4 h-4 shrink-0" /> If a side effect is severe (trouble breathing, swelling of the face, a bad rash), stop and call 122 or go to an emergency room. Doctors who can open your record see this diary. &ldquo;Report to the Ministry&rdquo; sends it to the national pharmacovigilance centre, which tracks medicine safety in Iraq.</p>
      <form onSubmit={add} className="card space-y-3">
        <h2 className="font-semibold text-slate-900">Note a side effect</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="s-med">Medicine</label><input id="s-med" className="input" required maxLength={200} value={f.medicine} onChange={(e) => setF({ ...f, medicine: e.target.value })} /></div>
          <div><label className="label" htmlFor="s-eff">What happened</label><input id="s-eff" className="input" required maxLength={200} placeholder="e.g. dry cough" value={f.effect} onChange={(e) => setF({ ...f, effect: e.target.value })} /></div>
          <div><label className="label" htmlFor="s-sev">How bad</label><select id="s-sev" className="input" value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value })}><option value="mild">Mild</option><option value="moderate">Moderate</option><option value="severe">Severe</option></select></div>
          <div className="flex gap-2"><div className="flex-1"><label className="label" htmlFor="s-start">Started</label><input id="s-start" type="date" className="input" required max={today()} value={f.started_on} onChange={(e) => setF({ ...f, started_on: e.target.value })} /></div>
            <div className="flex-1"><label className="label" htmlFor="s-end">Ended (optional)</label><input id="s-end" type="date" className="input" value={f.ended_on} onChange={(e) => setF({ ...f, ended_on: e.target.value })} /></div></div>
        </div>
        <div><label className="label" htmlFor="s-note">Notes (optional)</label><textarea id="s-note" className="input" rows={2} maxLength={1000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <button className="btn-primary">Save</button>
      </form>
      <section className="card">
        <h2 className="font-semibold text-slate-900">My diary</h2>
        {!items ? <p className="text-sm text-slate-500">Loading…</p> : items.length === 0 ? <p className="mt-1 text-sm text-slate-500">Nothing noted.</p> : (
          <ul className="mt-2 divide-y divide-slate-100">{items.map((s) => (
            <li key={s.id} className="flex items-start gap-3 py-2 text-sm">
              <div className="min-w-0 flex-1"><div><b>{s.medicine}</b>: {s.effect} <Pill tone={tone[s.severity]}>{s.severity}</Pill></div>
                <div className="text-xs text-slate-500">{fmtDate(s.started_on)}{s.ended_on ? ` to ${fmtDate(s.ended_on)}` : " · still going"}{s.note ? ` · ${s.note}` : ""}</div></div>
              {(() => { const r = reports.find((x) => x.side_effect_id === s.id); return r
                ? <span className="shrink-0 text-xs text-green-700" title="Sent to the national pharmacovigilance centre">Reported · {r.reference}</span>
                : <button className="shrink-0 text-xs font-medium text-health-700 hover:underline" onClick={() => report(s)}>Report to the Ministry</button>; })()}
              <button className="text-slate-400 hover:text-red-600" onClick={() => remove(s.id)} aria-label="Delete"><Trash2 className="w-4 h-4" /></button>
            </li>))}</ul>
        )}
      </section>
    </div>
  );
}

function SelfMedicines() {
  const [items, setItems] = useState<Med[] | null>(null);
  const [f, setF] = useState({ name: "", dosage: "", frequency: "", start_date: today(), notes: "" });
  const [msg, setMsg] = useState("");
  useEffect(() => { api("/api/self/medicines").then((d) => d.success && setItems(d.data)); }, []);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const d = await api("/api/self/medicines", "POST", { ...f, notes: f.notes || null });
    if (d.success) { setItems(d.data.items); setF({ name: "", dosage: "", frequency: "", start_date: today(), notes: "" }); setMsg(""); } else setMsg(errText(d));
  }
  async function remove(id: string) { const d = await api(`/api/self/medicines/${id}`, "DELETE"); if (d.success) setItems(d.data.items); }
  return (
    <div className="space-y-4">
      <form onSubmit={add} className="card space-y-3">
        <h2 className="font-semibold text-slate-900">Add a medicine you take</h2>
        <p className="text-sm text-slate-500">Bought at a pharmacy without a prescription, herbal, or prescribed abroad. Doctors see it marked &ldquo;added by the patient&rdquo; and can check it against new prescriptions.</p>
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="sm:col-span-2"><label className="label" htmlFor="m-name">Medicine</label><input id="m-name" className="input" required maxLength={200} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div><label className="label" htmlFor="m-dose">Dose</label><input id="m-dose" className="input" required maxLength={100} placeholder="500 mg" value={f.dosage} onChange={(e) => setF({ ...f, dosage: e.target.value })} /></div>
          <div><label className="label" htmlFor="m-freq">How often</label><input id="m-freq" className="input" required maxLength={100} placeholder="twice a day" value={f.frequency} onChange={(e) => setF({ ...f, frequency: e.target.value })} /></div>
          <div><label className="label" htmlFor="m-start">Since</label><input id="m-start" type="date" className="input" required max={today()} value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></div>
          <div className="sm:col-span-3"><label className="label" htmlFor="m-notes">Notes (optional)</label><input id="m-notes" className="input" maxLength={500} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        </div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <button className="btn-primary">Add</button>
      </form>
      {!items ? null : items.length === 0 ? <EmptyState icon={PillIcon} title="No medicines added" body="Your prescriptions from doctors are under My prescriptions." /> : (
        <section className="card"><ul className="divide-y divide-slate-100">{items.map((m) => (
          <li key={m.id} className="flex items-center gap-3 py-2 text-sm"><span className="min-w-0 flex-1"><b>{m.name}</b> {m.dosage}, {m.frequency} · since {fmtDate(m.start_date)}{m.notes ? ` · ${m.notes}` : ""}</span>
            <button className="text-slate-400 hover:text-red-600" onClick={() => remove(m.id)} aria-label="Delete"><Trash2 className="w-4 h-4" /></button></li>))}</ul></section>
      )}
    </div>
  );
}
