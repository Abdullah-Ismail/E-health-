"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { History, Flag, Siren, X, Lock } from "lucide-react";
import { PageHeader, Pill, fmtDate } from "@/components/portal-ui";

interface Row {
  id: string; action: string; label: string; created_at: string;
  actor_name: string | null; actor_role: string | null; actor_detail: string | null; facility_name: string | null; ip_address: string | null;
  emergency: boolean; reason: string | null; report_status: string | null;
}

const ROLE: Record<string, string> = { doctor: "Doctor", facility_admin: "Hospital staff", pharmacist: "Pharmacist", nurse: "Nurse", admin: "Ministry", patient: "Guardian", hospital_system: "Hospital system (FHIR)" };

export default function AccessLogPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reporting, setReporting] = useState<Row | null>(null);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(() => {
    const qs = new URLSearchParams();
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    fetch(`/api/privacy/access-log?${qs}`).then((r) => r.json()).then((d) => setRows(d.success ? d.data : []));
  }, [from, to]);
  useEffect(() => { load(); }, [load]);

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!reporting) return;
    const r = await fetch(`/api/privacy/access-log/${reporting.id}/report`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }),
    });
    const d = await r.json();
    if (d.success) { setReporting(null); setReason(""); setMsg("Thank you. Your report was received and will be reviewed."); load(); }
    else setMsg(d.fields?.reason || d.error || "Could not send the report");
  }

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={History} title="Who opened my record" subtitle="Every time a doctor, hospital or pharmacy opens or adds to your record, it is listed here">
        <Link href="/dashboard/privacy" className="btn-secondary"><Lock className="w-4 h-4" /> Who can see my record</Link>
      </PageHeader>

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
        <div><label className="label" htmlFor="from">From</label><input id="from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div><label className="label" htmlFor="to">To</label><input id="to" type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        {(from || to) && <button className="btn-secondary" onClick={() => { setFrom(""); setTo(""); }}>Clear</button>}
        <p className="ms-auto max-w-xs text-xs text-slate-500">Don&apos;t recognise someone? Use Report and the ministry&apos;s data protection team will look into it.</p>
      </div>

      {msg && <div className="mb-4 rounded-xl bg-health-50 p-3 text-sm text-health-800">{msg}</div>}

      {!rows ? <div className="card text-sm text-slate-500">Loading…</div> : rows.length === 0 ? (
        <div className="card text-sm text-slate-500">Nobody has opened your record in this period.</div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr><th className="px-4 py-2.5 text-start font-medium">When</th><th className="px-4 py-2.5 text-start font-medium">Who</th><th className="px-4 py-2.5 text-start font-medium">Where</th><th className="px-4 py-2.5 text-start font-medium">What</th><th className="px-4 py-2.5" /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className={r.emergency ? "bg-red-50/50" : ""}>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">{fmtDate(r.created_at, "d MMM yyyy, HH:mm")}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{r.actor_name ?? "Hospital system"}</div>
                    <div className="text-xs text-slate-500">{[r.actor_role ? ROLE[r.actor_role] ?? r.actor_role : null, r.actor_detail].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{r.facility_name ?? "—"}{r.ip_address && <div className="text-xs text-slate-400">IP {r.ip_address}</div>}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {r.emergency && <Pill tone="red"><Siren className="me-1 w-3 h-3" /> Emergency</Pill>}
                      <span className="text-slate-800">{r.label}</span>
                    </div>
                    {r.emergency && r.reason && <div className="mt-0.5 text-xs text-slate-500">Reason: &ldquo;{r.reason}&rdquo;</div>}
                  </td>
                  <td className="px-4 py-3 text-end">
                    {r.report_status ? <Pill tone="amber">Reported</Pill> : (
                      <button onClick={() => { setReporting(r); setMsg(""); }} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-red-50 hover:text-red-700">
                        <Flag className="w-3.5 h-3.5" /> Report
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {reporting && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="rep-title">
          <form onSubmit={submitReport} className="card w-full max-w-md">
            <div className="flex items-start justify-between">
              <h2 id="rep-title" className="font-semibold text-slate-900">Report this access</h2>
              <button type="button" onClick={() => setReporting(null)} aria-label="Close" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <p className="mt-1 text-sm text-slate-600">{reporting.actor_name ?? "A hospital system"} · {reporting.label.toLowerCase()} · {fmtDate(reporting.created_at, "d MMM yyyy, HH:mm")}</p>
            <label className="label mt-4" htmlFor="reason">What is wrong?</label>
            <textarea id="reason" className="input min-h-[96px]" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: I have never been to this hospital, or I don't know this doctor." />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setReporting(null)}>Cancel</button>
              <button type="submit" className="btn-primary"><Flag className="w-4 h-4" /> Send report</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
