"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { format, formatDistanceToNow } from "date-fns";
import { Pill, AlertCircle, Check, X, ChevronRight } from "lucide-react";

interface Refill {
  id: string; status: "pending" | "approved" | "rejected";
  requested_at: string; decided_at: string | null; decision_note: string | null; extended_days: number | null;
  medication_id: string; patient_id: string;
  medication_name: string; dosage: string; frequency: string; start_date: string; end_date: string | null;
  medication_status: string;
  patient_first_name: string; patient_last_name: string; patient_age: number; allergy_count: number;
  decided_by_first_name: string | null; decided_by_last_name: string | null;
}

type Tab = "pending" | "decided";

export default function DoctorRefillsPage() {
  const [tab, setTab] = useState<Tab>("pending");
  const [rows, setRows] = useState<Refill[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");
  const [rejecting, setRejecting] = useState<Refill | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback((t: Tab) => {
    setLoading(true);
    fetch(`/api/doctor/refills?status=${t}`).then(r => r.json())
      .then(d => { if (d.success) setRows(d.data); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(tab); }, [tab, load]);

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(""), 3500); }

  async function decide(r: Refill, decision: "approve" | "reject") {
    setBusy(r.id);
    const note = (notes[r.id] || "").trim();
    const res = await fetch(`/api/doctor/refills/${r.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, ...(note ? { note } : {}) }),
    });
    const data = await res.json().catch(() => ({ success: false, error: "Request failed" }));
    setBusy(null);
    if (data.success) {
      showToast(`${decision === "approve" ? "Approved" : "Rejected"} ${r.medication_name} for ${r.patient_first_name} ${r.patient_last_name}`);
      setRejecting(null);
      setRows(rs => rs.filter(x => x.id !== r.id));
      window.dispatchEvent(new Event("refills-changed"));
    } else {
      showToast(data.error || "Could not save decision");
      if (res.status === 409) load(tab);
    }
  }

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Refill requests</h1>
        <p className="text-slate-500 text-sm mt-1">Medication refills your patients have asked for. Approving extends the medication by 30 days.</p>
      </div>

      <div className="flex gap-1 mb-5 rounded-xl bg-slate-100 p-1 w-fit">
        {(["pending", "decided"] as Tab[]).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`rounded-lg px-4 py-1.5 text-sm transition ${tab === t ? "bg-white shadow-sm font-medium text-slate-900" : "text-slate-500 hover:text-slate-700"}`}>
            {t === "pending" ? "Waiting for you" : "Decided"}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : rows.length === 0 ? (
        <div className="card text-center text-slate-400 py-10 text-sm">
          {tab === "pending" ? "No refill requests waiting. You're all caught up." : "No decided refill requests yet."}
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map(r => (
            <div key={r.id} className="card">
              <div className="flex items-start gap-4">
                <div className="rounded-xl p-3 bg-blue-50 shrink-0"><Pill className="w-5 h-5 text-blue-600" /></div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-900">
                    {r.medication_name} <span className="text-slate-400 font-normal text-sm">{r.dosage} · {r.frequency}</span>
                  </div>
                  <Link href={`/doctor/patients/${r.patient_id}`} className="text-sm text-blue-700 hover:underline inline-flex items-center gap-0.5">
                    {r.patient_first_name} {r.patient_last_name}, {r.patient_age} yrs <ChevronRight className="w-3 h-3" />
                  </Link>
                  <div className="text-xs text-slate-500 mt-1">
                    Requested {formatDistanceToNow(new Date(r.requested_at), { addSuffix: true })}
                    {` · taking since ${format(new Date(r.start_date), "d MMM yyyy")}`}
                    {r.end_date ? ` · current supply ends ${format(new Date(r.end_date), "d MMM yyyy")}` : " · ongoing"}
                  </div>
                  {r.allergy_count > 0 && (
                    <span className="mt-1.5 inline-flex items-center gap-1 text-xs text-red-600 bg-red-50 rounded-full px-2 py-0.5">
                      <AlertCircle className="w-3 h-3" />{r.allergy_count} recorded allerg{r.allergy_count !== 1 ? "ies" : "y"}, check the chart
                    </span>
                  )}
                  {r.status !== "pending" && (
                    <div className={`text-xs mt-2 ${r.status === "approved" ? "text-emerald-700" : "text-red-600"}`}>
                      {r.status === "approved" ? "Approved" : "Rejected"}
                      {r.decided_by_first_name ? ` by Dr. ${r.decided_by_first_name} ${r.decided_by_last_name}` : ""}
                      {r.decided_at ? ` on ${format(new Date(r.decided_at), "d MMM yyyy, HH:mm")}` : ""}
                      {r.status === "approved" && r.extended_days ? ` · extended ${r.extended_days} days` : ""}
                      {r.decision_note ? ` · "${r.decision_note}"` : ""}
                    </div>
                  )}
                </div>
                {r.status === "pending" && (
                  <div className="flex gap-2 shrink-0">
                    <button disabled={busy === r.id} onClick={() => decide(r, "approve")}
                      className="btn-primary text-xs py-1.5 inline-flex items-center gap-1 disabled:opacity-50">
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button disabled={busy === r.id} onClick={() => setRejecting(rejecting?.id === r.id ? null : r)}
                      className="btn-secondary text-xs py-1.5 inline-flex items-center gap-1 disabled:opacity-50">
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
              {r.status === "pending" && (
                <div className="mt-3 pl-14">
                  <textarea value={notes[r.id] || ""} onChange={e => setNotes(n => ({ ...n, [r.id]: e.target.value }))}
                    maxLength={1000} rows={rejecting?.id === r.id ? 2 : 1}
                    placeholder={rejecting?.id === r.id ? "Reason for the patient (e.g. please book a review visit first)" : "Optional note to the patient"}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400" />
                  {rejecting?.id === r.id && (
                    <div className="flex justify-end gap-2 mt-2">
                      <button onClick={() => setRejecting(null)} className="btn-secondary text-xs py-1.5">Cancel</button>
                      <button disabled={busy === r.id} onClick={() => decide(r, "reject")}
                        className="rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs px-3 py-1.5 disabled:opacity-50">
                        Confirm reject
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 rounded-xl bg-slate-900 text-white text-sm px-4 py-3 shadow-lg">{toast}</div>
      )}
    </div>
  );
}
