"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { FileSignature } from "lucide-react";
import { PageHeader, Pill, fmtDate } from "@/components/portal-ui";
import { REPORT_REQUEST_TYPES, REPORT_REQUEST_LABELS } from "@/lib/public-health-shared";

interface Req { id: string; report_type: keyof typeof REPORT_REQUEST_LABELS; reason: string | null; status: string; scheduled_at: string | null; staff_note: string | null; report_number: string | null; created_at: string; facility_name: string }
interface Fac { id: string; name: string; type: string }
const STATUS: Record<string, { l: string; t: "slate" | "blue" | "green" | "red" }> = {
  requested: { l: "Waiting for an appointment", t: "slate" }, scheduled: { l: "Examination booked", t: "blue" },
  issued: { l: "Report ready", t: "green" }, declined: { l: "Not accepted", t: "red" }, cancelled: { l: "Cancelled", t: "slate" },
};

/** Apply for a medical report: driving licence, Hajj, disability, fitness (e-Nabız report applications). */
export default function ReportRequestsPage() {
  const [items, setItems] = useState<Req[]>([]);
  const [facs, setFacs] = useState<Fac[]>([]);
  const [f, setF] = useState({ reportType: "driving_licence", facilityId: "", reason: "" });
  const [msg, setMsg] = useState("");
  useEffect(() => {
    fetch("/api/report-requests").then((r) => r.json()).then((d) => d.success && setItems(d.data));
    fetch("/api/facilities").then((r) => r.json()).then((d) => d.success && setFacs(d.data.facilities));
  }, []);

  async function apply(e: React.FormEvent) {
    e.preventDefault();
    const d = await fetch("/api/report-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) }).then((r) => r.json());
    if (d.success) { setItems(d.data); setF({ ...f, reason: "" }); setMsg(""); } else setMsg(d.fields ? Object.values(d.fields).join(" · ") : d.error);
  }
  async function cancel(id: string) {
    const d = await fetch(`/api/report-requests/${id}`, { method: "DELETE" }).then((r) => r.json());
    if (d.success) setItems(d.data);
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={FileSignature} title="Apply for a medical report" subtitle="Choose the report and where to be examined. The facility books an examination and tells you here." />
      <form onSubmit={apply} className="card grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-slate-600">Report
          <select className="input mt-1 block w-full" value={f.reportType} onChange={(e) => setF({ ...f, reportType: e.target.value })}>
            {REPORT_REQUEST_TYPES.map((t) => <option key={t} value={t}>{REPORT_REQUEST_LABELS[t]}</option>)}
          </select>
        </label>
        <label className="text-sm text-slate-600">Where
          <select className="input mt-1 block w-full" value={f.facilityId} onChange={(e) => setF({ ...f, facilityId: e.target.value })} required>
            <option value="">Choose a hospital or health centre</option>
            {facs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label className="text-sm text-slate-600 sm:col-span-2">Anything they should know (optional)<textarea rows={2} className="input mt-1 block w-full" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
        <div className="sm:col-span-2"><button className="btn-primary text-sm">Apply</button>{msg && <span className="ms-3 text-sm text-red-600">{msg}</span>}</div>
      </form>
      {items.length > 0 && (
        <div className="card mt-6 divide-y divide-slate-100 p-0">
          {items.map((r) => (
            <div key={r.id} className="flex flex-wrap items-start gap-3 p-4" data-request-status={r.status}>
              <div className="min-w-0 flex-1">
                <div className="font-medium text-slate-900">{REPORT_REQUEST_LABELS[r.report_type]}</div>
                <div className="text-xs text-slate-500">{r.facility_name} · applied {fmtDate(r.created_at)}</div>
                {r.scheduled_at && r.status === "scheduled" && <div className="mt-1 text-sm text-blue-800">Examination: {fmtDate(r.scheduled_at, "EEE d MMM yyyy, HH:mm")}</div>}
                {r.staff_note && <div className="mt-1 text-sm text-slate-600">{r.staff_note}</div>}
                {r.status === "issued" && <Link href="/dashboard/reports" className="mt-1 inline-block text-sm text-health-700 underline">Open {r.report_number ?? "the report"}</Link>}
              </div>
              <Pill tone={STATUS[r.status].t}>{STATUS[r.status].l}</Pill>
              {["requested", "scheduled"].includes(r.status) && <button onClick={() => cancel(r.id)} className="text-xs text-slate-400 hover:text-red-600">Cancel</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
