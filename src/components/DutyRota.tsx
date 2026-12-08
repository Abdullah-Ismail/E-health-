"use client";
import { useEffect, useState } from "react";
import { Moon, Trash2 } from "lucide-react";

interface Duty { id: string; duty_date: string; starts_at: string; ends_at: string }

/** The pharmacy's night/holiday duty days, published on the public /pharmacies-on-duty page. */
export default function DutyRota() {
  const [items, setItems] = useState<Duty[]>([]);
  const [f, setF] = useState({ dutyDate: "", startsAt: "18:00", endsAt: "08:00" });
  const [msg, setMsg] = useState("");
  useEffect(() => { fetch("/api/pharmacy/duty").then((r) => r.json()).then((d) => d.success && setItems(d.data)); }, []);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const d = await fetch("/api/pharmacy/duty", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) }).then((r) => r.json());
    if (d.success) { setItems(d.data); setMsg(""); } else setMsg(d.fields ? Object.values(d.fields).join(" · ") : d.error);
  }
  async function remove(id: string) {
    const d = await fetch(`/api/pharmacy/duty?id=${id}`, { method: "DELETE" }).then((r) => r.json());
    if (d.success) setItems(d.data);
  }
  return (
    <div className="card mt-4 p-4" data-card="duty-rota">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900"><Moon className="w-4 h-4 text-indigo-500" /> Night duty</h2>
      <p className="mb-2 text-xs text-slate-500">Shown to the public on <a href="/pharmacies-on-duty" target="_blank" className="underline">Pharmacies on duty</a>.</p>
      <ul className="space-y-1 text-xs">
        {items.map((d) => (
          <li key={d.id} className="flex items-center gap-2"><span className="flex-1 text-slate-700">{d.duty_date} · {d.starts_at} to {d.ends_at}</span>
            <button onClick={() => remove(d.id)} aria-label="Remove" className="text-slate-400 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button></li>
        ))}
        {items.length === 0 && <li className="text-slate-400">No duty days planned.</li>}
      </ul>
      <form onSubmit={add} className="mt-3 flex flex-wrap gap-1.5 text-xs">
        <input type="date" className="input py-1 text-xs" value={f.dutyDate} onChange={(e) => setF({ ...f, dutyDate: e.target.value })} required aria-label="Duty date" />
        <input type="time" className="input w-24 py-1 text-xs" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} aria-label="From" />
        <input type="time" className="input w-24 py-1 text-xs" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} aria-label="To" />
        <button className="btn-secondary px-2 py-1 text-xs">Add</button>
      </form>
      {msg && <p className="mt-1 text-xs text-red-600">{msg}</p>}
    </div>
  );
}
