"use client";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { FileSignature } from "lucide-react";
import { REPORT_REQUEST_LABELS } from "@/lib/public-health-shared";

interface Req { id: string; report_type: keyof typeof REPORT_REQUEST_LABELS; reason: string | null; status: string; scheduled_at: string | null; staff_note: string | null; created_at: string; patient_name: string; national_id: string; age: number }
const STATUS_CLS: Record<string, string> = { requested: "bg-amber-100 text-amber-800", scheduled: "bg-blue-100 text-blue-800", issued: "bg-green-100 text-green-800", declined: "bg-red-100 text-red-800", cancelled: "bg-slate-100 text-slate-600" };

/** Registration desk: medical report applications made to this facility. */
export default function HospitalReportRequests() {
  const [items, setItems] = useState<Req[] | null>(null);
  const load = () => fetch("/api/hospital/report-requests").then((r) => r.json()).then((d) => setItems(d.success ? d.data : []));
  useEffect(() => { load(); }, []);
  return (
    <div className="p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><FileSignature className="w-6 h-6 text-indigo-600" /> Report applications</h1>
        <p className="text-slate-500 text-sm mt-1">Patients applying for a driving licence, Hajj, disability or fitness report here. Book the examination; a doctor writes the report from the patient&apos;s chart, then mark it issued.</p>
      </div>
      {!items ? <p className="text-sm text-slate-400">Loading…</p> : items.length === 0 ? <p className="card text-sm text-slate-500">No applications.</p> : (
        <div className="card divide-y divide-slate-100 p-0">
          {items.map((r) => <Row key={r.id} r={r} onDone={load} />)}
        </div>
      )}
    </div>
  );
}

function Row({ r, onDone }: { r: Req; onDone: () => void }) {
  const open = ["requested", "scheduled"].includes(r.status);
  const [when, setWhen] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  async function act(body: object) {
    const d = await fetch(`/api/hospital/report-requests/${r.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json());
    if (d.success) { setMsg(""); onDone(); } else setMsg(d.fields ? Object.values(d.fields).join(" · ") : d.error);
  }
  return (
    <div className="p-4" data-request={r.id}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-slate-900">{r.patient_name}</span>
        <span className="text-xs text-slate-500">{r.age} y · ID •••• {r.national_id.slice(-4)}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLS[r.status]}`}>{r.status}</span>
        <span className="ms-auto text-xs text-slate-400">applied {format(new Date(r.created_at), "d MMM yyyy")}</span>
      </div>
      <div className="mt-1 text-sm text-slate-700">{REPORT_REQUEST_LABELS[r.report_type]}{r.reason && <span className="text-slate-500"> · {r.reason}</span>}</div>
      {r.scheduled_at && <div className="text-xs text-blue-700">Examination {format(new Date(r.scheduled_at), "EEE d MMM yyyy, HH:mm")}</div>}
      {open && (
        <div className="mt-3 flex flex-wrap items-end gap-2 text-sm">
          <input type="datetime-local" className="input w-56" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Examination time" />
          <button disabled={!when} onClick={() => act({ status: "scheduled", scheduledAt: new Date(when).toISOString(), staffNote: note || null })} className="btn-secondary text-xs disabled:opacity-50">Book examination</button>
          <input className="input w-56" placeholder="Note to the patient" value={note} onChange={(e) => setNote(e.target.value)} />
          <button onClick={() => act({ status: "issued", staffNote: note || null })} className="btn-secondary text-xs">Mark issued</button>
          <button onClick={() => act({ status: "declined", staffNote: note })} className="btn-secondary text-xs text-red-600">Decline</button>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-red-600">{msg}</p>}
    </div>
  );
}
