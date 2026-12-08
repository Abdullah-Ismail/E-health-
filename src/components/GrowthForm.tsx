"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";

interface Row { id: string; measured_on: string; weight_kg: number | null; height_cm: number | null; note: string | null }

/** A parent adds a weight/height measured at home; the chart (server side) refreshes. */
export default function GrowthForm({ homeRows }: { homeRows: Row[] }) {
  const router = useRouter();
  const [f, setF] = useState({ measured_on: new Date().toISOString().slice(0, 10), weight_kg: "", height_cm: "" });
  const [msg, setMsg] = useState("");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const d = await fetch("/api/self/measurements", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ measured_on: f.measured_on, weight_kg: f.weight_kg || null, height_cm: f.height_cm || null }),
    }).then((r) => r.json());
    if (d.success) { setF({ ...f, weight_kg: "", height_cm: "" }); setMsg(""); router.refresh(); }
    else setMsg(d.fields ? Object.values(d.fields).join(" · ") : d.error ?? "Could not save");
  }
  async function remove(id: string) {
    const d = await fetch(`/api/self/measurements/${id}`, { method: "DELETE" }).then((r) => r.json());
    if (d.success) router.refresh();
  }

  return (
    <section className="card">
      <h2 className="font-semibold text-slate-900">Add a measurement from home</h2>
      <p className="mt-0.5 text-sm text-slate-500">Weigh without shoes and heavy clothes. Under 2 years, measure length lying down.</p>
      <form onSubmit={add} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm text-slate-600">Date<input type="date" className="input mt-1 block" value={f.measured_on} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setF({ ...f, measured_on: e.target.value })} required /></label>
        <label className="text-sm text-slate-600">Weight (kg)<input type="number" step="0.01" min="0.5" max="199" className="input mt-1 block w-28" value={f.weight_kg} onChange={(e) => setF({ ...f, weight_kg: e.target.value })} /></label>
        <label className="text-sm text-slate-600">Length / height (cm)<input type="number" step="0.1" min="25" max="249" className="input mt-1 block w-28" value={f.height_cm} onChange={(e) => setF({ ...f, height_cm: e.target.value })} /></label>
        <button className="btn-primary inline-flex items-center gap-1.5"><Plus className="h-4 w-4" /> Add</button>
      </form>
      {msg && <p className="mt-2 text-sm text-red-600">{msg}</p>}
      {homeRows.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 text-sm">
          {homeRows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2">
              <span className="w-28 text-slate-500">{r.measured_on.slice(0, 10)}</span>
              <span className="flex-1 text-slate-800">{[r.weight_kg && `${r.weight_kg} kg`, r.height_cm && `${r.height_cm} cm`].filter(Boolean).join(" · ")}</span>
              <button onClick={() => remove(r.id)} className="text-slate-400 hover:text-red-600" aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
