"use client";
import { useState } from "react";
import { NotebookPen } from "lucide-react";

/** "My notes for this visit": questions and symptoms to mention. Shown to the doctor with the booking. */
export default function VisitNote({ appointmentId, initial }: { appointmentId: string; initial: string | null }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(initial ?? "");
  const [saved, setSaved] = useState(initial ?? "");
  const [msg, setMsg] = useState("");
  async function save() {
    const d = await fetch(`/api/appointments/${appointmentId}/note`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note }) }).then((r) => r.json());
    if (d.success) { setSaved(d.data.note ?? ""); setOpen(false); setMsg(""); } else setMsg(d.error);
  }
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-2 flex w-full items-start gap-1.5 text-start text-xs text-slate-500 hover:text-health-700">
        <NotebookPen className="mt-0.5 w-3.5 h-3.5 shrink-0" />
        {saved ? <span className="whitespace-pre-line text-slate-700">{saved}</span> : <span>Add notes for this visit (questions to ask, symptoms to mention)</span>}
      </button>
    );
  }
  return (
    <div className="mt-2 space-y-2">
      <textarea className="input text-sm" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Notes for this visit" autoFocus />
      {msg && <p className="text-xs text-red-600">{msg}</p>}
      <div className="flex gap-2"><button className="btn-primary text-xs px-3 py-1.5" onClick={save}>Save</button><button className="btn-secondary text-xs px-3 py-1.5" onClick={() => { setNote(saved); setOpen(false); }}>Cancel</button></div>
      <p className="text-[11px] text-slate-400">Your doctor sees these notes with the booking.</p>
    </div>
  );
}
