"use client";
import { useEffect, useState } from "react";
import { Megaphone } from "lucide-react";
import { PageHeader, Pill, fmtDate } from "@/components/portal-ui";

interface Item { id: string; reference: string; kind: string; subject: string; body: string; status: string; answer: string | null; created_at: string; facility_name: string | null }
interface Fac { id: string; name: string }
const KINDS = [["complaint", "Complaint"], ["suggestion", "Suggestion or idea"], ["thanks", "Thanks"]] as const;
const STATUS: Record<string, { l: string; t: "slate" | "amber" | "green" }> = { received: { l: "Received", t: "slate" }, in_review: { l: "In review", t: "amber" }, answered: { l: "Answered", t: "green" } };

/** Complaints, ideas and thanks to the Ministry of Health. */
export default function FeedbackPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [facs, setFacs] = useState<Fac[]>([]);
  const [f, setF] = useState({ kind: "suggestion", facilityId: "", subject: "", body: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = () => fetch("/api/feedback").then((r) => r.json()).then((d) => d.success && setItems(d.data));
  useEffect(() => { load(); fetch("/api/facilities").then((r) => r.json()).then((d) => d.success && setFacs(d.data.facilities)); }, []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const d = await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, facilityId: f.facilityId || null }) }).then((r) => r.json());
    if (d.success) { setMsg({ ok: true, text: `Sent. Your reference is ${d.data.reference}.` }); setF({ kind: "suggestion", facilityId: "", subject: "", body: "" }); load(); }
    else setMsg({ ok: false, text: d.fields ? Object.values(d.fields).join(" · ") : d.error });
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={Megaphone} title="Tell the Ministry" subtitle="Send a complaint, an idea or thanks to the Ministry of Health. You get a reference number to follow it." />
      <form onSubmit={send} className="card space-y-3">
        <div className="flex flex-wrap gap-2">
          {KINDS.map(([k, l]) => (
            <button type="button" key={k} onClick={() => setF({ ...f, kind: k })}
              className={`rounded-full border px-3.5 py-1.5 text-sm ${f.kind === k ? "border-health-600 bg-health-600 text-white" : "border-slate-200 bg-white text-slate-600"}`}>{l}</button>
          ))}
        </div>
        <label className="block text-sm text-slate-600">About a facility (optional)
          <select className="input mt-1 block w-full" value={f.facilityId} onChange={(e) => setF({ ...f, facilityId: e.target.value })}>
            <option value="">Not about one place</option>
            {facs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label className="block text-sm text-slate-600">Subject<input className="input mt-1 block w-full" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} required /></label>
        <label className="block text-sm text-slate-600">Message<textarea className="input mt-1 block w-full" rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} required /></label>
        <button className="btn-primary text-sm">Send</button>
        {msg && <p className={`text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.text}</p>}
      </form>
      {items.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 font-semibold text-slate-900">What I sent</h2>
          <div className="card divide-y divide-slate-100 p-0">
            {items.map((i) => (
              <div key={i.id} className="p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-900">{i.subject}</span>
                  <Pill tone={STATUS[i.status].t}>{STATUS[i.status].l}</Pill>
                  <span className="ms-auto font-mono text-xs text-slate-400">{i.reference}</span>
                </div>
                <div className="mt-0.5 text-xs text-slate-500">{KINDS.find((k) => k[0] === i.kind)?.[1]} · {fmtDate(i.created_at)}{i.facility_name ? ` · ${i.facility_name}` : ""}</div>
                {i.answer && <p className="mt-2 rounded-lg bg-green-50 p-2 text-sm text-green-900">{i.answer}</p>}
              </div>
            ))}
          </div>
        </section>
      )}
      <p className="mt-6 text-xs text-slate-500">The Ministry&apos;s answers will show here once the Ministry module is installed. For an emergency, call 122.</p>
    </div>
  );
}
