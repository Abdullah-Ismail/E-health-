"use client";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { BedDouble, Send, UserPlus } from "lucide-react";
import { CONDITION_LABELS } from "@/lib/public-health-shared";

interface Data { contacts: { id: string; relationship: string; name: string }[]; updates: { id: string; condition: string; unit: string | null; message: string; created_at: string; author: string | null }[] }

/** Hospital ward / ICU: short condition updates sent to the patient's chosen relatives. */
export default function RelativeUpdatesCard({ patientId }: { patientId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [u, setU] = useState({ condition: "stable", unit: "", message: "" });
  const [c, setC] = useState({ nationalId: "", relationship: "" });
  const [msg, setMsg] = useState("");
  const url = `/api/hospital/patients/${patientId}/relatives`;
  const load = () => fetch(url).then((r) => r.json()).then((d) => d.success && setData(d.data));
  useEffect(() => { load(); }, [patientId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function post(body: object) {
    const d = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
    setMsg(d.success ? d.message ?? "Saved" : d.fields ? Object.values(d.fields).join(" · ") : d.error);
    if (d.success) { load(); return true; }
    return false;
  }

  return (
    <div className="card" data-card="relative-updates">
      <div className="mb-1 flex items-center gap-2"><BedDouble className="h-5 w-5 text-indigo-600" /><h2 className="font-semibold text-slate-900">Updates for relatives</h2></div>
      <p className="mb-3 text-xs text-slate-500">For admitted and intensive care patients. Relatives get a notification with the condition and your message; they never see the record.</p>
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Relatives ({data?.contacts.length ?? 0})</div>
          {data?.contacts.map((x) => <div key={x.id} className="text-sm text-slate-700">{x.name} <span className="text-slate-400">· {x.relationship}</span></div>)}
          <form onSubmit={async (e) => { e.preventDefault(); if (await post({ action: "add_contact", ...c })) setC({ nationalId: "", relationship: "" }); }} className="mt-2 flex flex-wrap gap-2">
            <input className="input w-36 text-sm" placeholder="National ID" value={c.nationalId} onChange={(e) => setC({ ...c, nationalId: e.target.value })} required />
            <input className="input w-28 text-sm" placeholder="Relationship" value={c.relationship} onChange={(e) => setC({ ...c, relationship: e.target.value })} required />
            <button className="btn-secondary text-xs"><UserPlus className="h-3.5 w-3.5" /> Add</button>
          </form>
        </div>
        <form onSubmit={async (e) => { e.preventDefault(); if (await post({ action: "post_update", ...u })) setU({ ...u, message: "" }); }} className="space-y-2">
          <div className="flex gap-2">
            <select className="input text-sm" value={u.condition} onChange={(e) => setU({ ...u, condition: e.target.value })} aria-label="Condition">
              {Object.entries(CONDITION_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <input className="input flex-1 text-sm" placeholder="Unit, e.g. ICU bed 4" value={u.unit} onChange={(e) => setU({ ...u, unit: e.target.value })} />
          </div>
          <textarea className="input w-full text-sm" rows={2} placeholder="e.g. Slept well, breathing on his own since this morning." value={u.message} onChange={(e) => setU({ ...u, message: e.target.value })} required />
          <button className="btn-primary bg-indigo-600 text-sm hover:bg-indigo-700"><Send className="h-3.5 w-3.5" /> Send update</button>
        </form>
      </div>
      {msg && <p className="mt-2 text-sm text-slate-600">{msg}</p>}
      {data && data.updates.length > 0 && (
        <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
          {data.updates.map((x) => (
            <li key={x.id} className="text-slate-700"><span className="text-xs text-slate-400">{format(new Date(x.created_at), "d MMM HH:mm")} · {CONDITION_LABELS[x.condition]}{x.unit ? ` · ${x.unit}` : ""}</span> {x.message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
