"use client";
import { useEffect, useState } from "react";
import { BedDouble, Trash2, UserPlus } from "lucide-react";
import { PageHeader, Pill, fmtDate, EmptyState } from "@/components/portal-ui";
import { CONDITION_LABELS } from "@/lib/public-health-shared";

interface Update { id: string; condition: string; unit: string | null; message: string; created_at: string; facility: string | null }
interface Data {
  aboutMe: { id: string; relationship: string; name: string; added_by_facility: string | null; created_at: string }[];
  myRelatives: { id: string; relationship: string; name: string; updates: Update[] }[];
}
const TONE: Record<string, "green" | "blue" | "amber" | "red" | "slate"> = { stable: "blue", improving: "green", serious: "amber", critical: "red", discharged: "slate" };

/** Condition updates while someone is in hospital (e-Nabız intensive care updates for relatives). */
export default function RelativesPage() {
  const [data, setData] = useState<Data | null>(null);
  const [f, setF] = useState({ nationalId: "", relationship: "" });
  const [msg, setMsg] = useState("");
  const load = () => fetch("/api/relatives").then((r) => r.json()).then((d) => d.success && setData(d.data));
  useEffect(() => { load(); }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const d = await fetch("/api/relatives", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) }).then((r) => r.json());
    if (d.success) { setData(d.data); setF({ nationalId: "", relationship: "" }); setMsg(""); } else setMsg(d.fields ? Object.values(d.fields).join(" · ") : d.error);
  }
  async function remove(id: string) {
    const d = await fetch(`/api/relatives/${id}`, { method: "DELETE" }).then((r) => r.json());
    if (d.success) setData(d.data);
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={BedDouble} title="Relatives in hospital" subtitle="Short updates from the hospital ward or intensive care, without phoning or waiting at the door" />

      <section className="mb-6">
        <h2 className="mb-3 font-semibold text-slate-900">Updates about my relatives</h2>
        {!data ? <p className="text-sm text-slate-500">Loading…</p> : data.myRelatives.length === 0 ? (
          <EmptyState icon={BedDouble} title="No updates" body="When a relative chooses you, or a hospital adds you, their condition updates appear here." />
        ) : data.myRelatives.map((r) => (
          <div key={r.id} className="card mb-3" data-relative={r.name}>
            <div className="flex items-center justify-between gap-2">
              <div className="font-medium text-slate-900">{r.name} <span className="text-sm font-normal text-slate-500">· {r.relationship}</span></div>
              <button onClick={() => remove(r.id)} className="text-xs text-slate-400 hover:text-red-600">Stop updates</button>
            </div>
            {r.updates.length === 0 ? <p className="mt-2 text-sm text-slate-500">No updates yet.</p> : (
              <ol className="mt-3 space-y-3 border-s border-slate-200 ps-4">
                {r.updates.map((u) => (
                  <li key={u.id}>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <Pill tone={TONE[u.condition]}>{CONDITION_LABELS[u.condition]}</Pill>
                      {fmtDate(u.created_at, "d MMM yyyy, HH:mm")} · {u.facility}{u.unit ? ` · ${u.unit}` : ""}
                    </div>
                    <p className="mt-1 text-sm text-slate-800">{u.message}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </section>

      <section className="card">
        <h2 className="font-semibold text-slate-900">Who gets updates about me</h2>
        <p className="mt-0.5 text-sm text-slate-500">If you are admitted, the hospital sends these people short updates on your condition. They do not see your medical record. Up to 5 people.</p>
        {data && data.aboutMe.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100">
            {data.aboutMe.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="flex-1 text-slate-800">{c.name} <span className="text-slate-500">· {c.relationship}</span>{c.added_by_facility && <span className="text-xs text-slate-400"> · added by {c.added_by_facility}</span>}</span>
                <button onClick={() => remove(c.id)} aria-label="Remove" className="text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-sm text-slate-600">Their national ID<input className="input mt-1 block w-44" inputMode="numeric" value={f.nationalId} onChange={(e) => setF({ ...f, nationalId: e.target.value })} required /></label>
          <label className="text-sm text-slate-600">Relationship<input className="input mt-1 block w-36" placeholder="e.g. Son" value={f.relationship} onChange={(e) => setF({ ...f, relationship: e.target.value })} required /></label>
          <button className="btn-primary inline-flex items-center gap-1.5 text-sm"><UserPlus className="h-4 w-4" /> Add</button>
        </form>
        {msg && <p className="mt-2 text-sm text-red-600">{msg}</p>}
      </section>
    </div>
  );
}
