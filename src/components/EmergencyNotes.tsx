"use client";
import { useEffect, useState } from "react";
import { NotebookPen, Trash2, Pencil } from "lucide-react";

interface Note { id: string; subject: string; body: string; updated_at: string }

/** My emergency notes (e-Nabız "Acil Durum Notlarım"): what a doctor should know if I cannot speak. */
export default function EmergencyNotes() {
  const [items, setItems] = useState<Note[] | null>(null);
  const [edit, setEdit] = useState<Note | null>(null);
  const [f, setF] = useState({ subject: "", body: "" });
  const [msg, setMsg] = useState("");
  useEffect(() => { fetch("/api/self/emergency-notes").then((r) => r.json()).then((d) => d.success && setItems(d.data)); }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const d = await fetch(edit ? `/api/self/emergency-notes/${edit.id}` : "/api/self/emergency-notes", {
      method: edit ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) }).then((r) => r.json());
    if (d.success) { setItems(d.data.items); setF({ subject: "", body: "" }); setEdit(null); setMsg(""); } else setMsg(d.error);
  }
  async function remove(id: string) {
    const d = await fetch(`/api/self/emergency-notes/${id}`, { method: "DELETE" }).then((r) => r.json());
    if (d.success) setItems(d.data.items);
  }

  return (
    <section className="card">
      <h2 className="flex items-center gap-2 font-semibold text-slate-900"><NotebookPen className="w-4 h-4 text-red-600" /> My emergency notes</h2>
      <p className="mt-1 text-sm text-slate-500">What a doctor should know if you cannot speak: a pacemaker, a medicine you must not miss, a religious wish, who has your house key. Doctors see these with your emergency information.</p>
      <ul className="mt-3 space-y-2">
        {items?.map((n) => (
          <li key={n.id} className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm">
            <div className="min-w-0 flex-1"><div className="font-medium text-slate-900">{n.subject}</div><p className="whitespace-pre-line text-slate-600">{n.body}</p></div>
            <button className="text-slate-400 hover:text-slate-700" aria-label="Edit" onClick={() => { setEdit(n); setF({ subject: n.subject, body: n.body }); }}><Pencil className="w-4 h-4" /></button>
            <button className="text-slate-400 hover:text-red-600" aria-label="Delete" onClick={() => remove(n.id)}><Trash2 className="w-4 h-4" /></button>
          </li>
        ))}
      </ul>
      <form onSubmit={save} className="mt-3 space-y-2">
        <input className="input" required maxLength={120} placeholder="Subject, e.g. Pacemaker" aria-label="Subject" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
        <textarea className="input" required maxLength={2000} rows={2} placeholder="What should they know?" aria-label="Note" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <div className="flex gap-2"><button className="btn-primary">{edit ? "Save changes" : "Add note"}</button>
          {edit && <button type="button" className="btn-secondary" onClick={() => { setEdit(null); setF({ subject: "", body: "" }); }}>Cancel</button>}</div>
      </form>
    </section>
  );
}
