"use client";
import { useEffect, useState } from "react";
import { Users, Baby, Plus, Clock, ArrowRight, X, CheckCircle2, Info } from "lucide-react";
import { PageHeader, Pill, fmtDate } from "@/components/portal-ui";

interface Link {
  id: string; child_id: string; first_name: string; last_name: string; date_of_birth: string; age: number; gender: string;
  relationship: string; status: string; requested_at: string; verified_at: string | null; verified_facility: string | null;
  national_id_last4: string; adult: boolean;
}
const REL: Record<string, string> = { father: "Father", mother: "Mother", legal_guardian: "Legal guardian" };

export default function FamilyPage() {
  const [links, setLinks] = useState<Link[] | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ nationalId: "", dateOfBirth: "", relationship: "father" });
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState("");

  const load = () => fetch("/api/family").then((r) => r.json()).then((d) => {
    if (d.success) { setLinks(d.data.links); setActing(d.data.actingChildId); } else setLinks([]);
  });
  useEffect(() => { load(); }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy("add"); setMsg(null);
    const d = await fetch("/api/family/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }).then((r) => r.json());
    setBusy("");
    if (d.success) { setMsg({ tone: "ok", text: d.message }); setAdding(false); setForm({ nationalId: "", dateOfBirth: "", relationship: "father" }); load(); }
    else setMsg({ tone: "err", text: d.fields ? Object.values(d.fields).join(" · ") as string : d.error });
  }

  async function open(childId: string | null) {
    setBusy(childId || "me");
    const d = await fetch("/api/family/switch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ childId }) }).then((r) => r.json());
    if (d.success) window.location.href = "/dashboard";
    else { setBusy(""); setMsg({ tone: "err", text: d.error }); }
  }

  async function remove(id: string) {
    setBusy(id);
    await fetch(`/api/family/links/${id}`, { method: "DELETE" });
    setBusy(""); load();
  }

  const active = (links || []).filter((l) => l.status === "active" && !l.adult);
  const pending = (links || []).filter((l) => l.status === "pending");
  const other = (links || []).filter((l) => l.status === "rejected" || (l.status === "active" && l.adult));

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={Users} title="Family" subtitle="See and manage the health records of your children under 18">
        {!adding && <button className="btn-primary" onClick={() => { setAdding(true); setMsg(null); }}><Plus className="w-4 h-4" /> Add a child</button>}
      </PageHeader>

      {acting && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <span className="flex-1">You are viewing a child&apos;s record right now.</span>
          <button className="btn-secondary py-1.5" onClick={() => open(null)}>Back to my record</button>
        </div>
      )}
      {msg && <div className={`mb-4 rounded-xl p-3 text-sm ${msg.tone === "ok" ? "bg-health-50 text-health-800" : "bg-red-50 text-red-700"}`}>{msg.text}</div>}

      {adding && (
        <form onSubmit={add} className="card mb-6 space-y-4">
          <div className="flex items-start justify-between">
            <h2 className="font-semibold text-slate-900">Add a child</h2>
            <button type="button" onClick={() => setAdding(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="label" htmlFor="nid">Child&apos;s national ID</label><input id="nid" className="input" inputMode="numeric" maxLength={12} required value={form.nationalId} onChange={(e) => setForm({ ...form, nationalId: e.target.value.replace(/\D/g, "") })} placeholder="12 digits" /></div>
            <div><label className="label" htmlFor="dob">Date of birth</label><input id="dob" type="date" className="input" required value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} /></div>
            <div><label className="label" htmlFor="rel">You are the child&apos;s</label>
              <select id="rel" className="input" value={form.relationship} onChange={(e) => setForm({ ...form, relationship: e.target.value })}>
                <option value="father">Father</option><option value="mother">Mother</option><option value="legal_guardian">Legal guardian</option>
              </select></div>
          </div>
          <p className="flex gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600"><Info className="w-4 h-4 shrink-0 text-slate-400" />
            After you send this, take your national card and the child&apos;s card (or the court guardianship order) to any hospital or health centre registration desk. They confirm the link and you can then open the child&apos;s record here. Access ends when the child turns 18.</p>
          <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setAdding(false)}>Cancel</button><button className="btn-primary" disabled={busy === "add"}>{busy === "add" ? "Sending…" : "Send request"}</button></div>
        </form>
      )}

      {!links ? <div className="card text-sm text-slate-500">Loading…</div> : (
        <div className="space-y-6">
          <section>
            <h2 className="mb-2 text-sm font-semibold text-slate-700">My children</h2>
            {active.length === 0 ? <div className="card text-sm text-slate-500">No confirmed children yet. Use Add a child to link a son or daughter under 18.</div> : (
              <div className="grid gap-3 sm:grid-cols-2">
                {active.map((l) => (
                  <div key={l.id} className={`card flex flex-col gap-3 p-5 ${acting === l.child_id ? "ring-2 ring-amber-300" : ""}`}>
                    <div className="flex items-start gap-3">
                      <span className="grid h-11 w-11 place-items-center rounded-full bg-sky-50 text-sky-600"><Baby className="w-5 h-5" /></span>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900">{l.first_name} {l.last_name}</div>
                        <div className="text-xs text-slate-500">{l.age} years · born {fmtDate(l.date_of_birth)} · ID •••• {l.national_id_last4}</div>
                        <div className="mt-1 flex flex-wrap gap-1.5"><Pill tone="green"><CheckCircle2 className="me-1 w-3 h-3" /> {REL[l.relationship]}</Pill></div>
                      </div>
                    </div>
                    {l.verified_facility && <div className="text-xs text-slate-400">Confirmed at {l.verified_facility} on {fmtDate(l.verified_at)}</div>}
                    <div className="flex items-center justify-between">
                      <button onClick={() => remove(l.id)} disabled={busy === l.id} className="text-xs text-slate-400 hover:text-red-600">Remove</button>
                      <button onClick={() => open(l.child_id)} disabled={!!busy} className="btn-primary py-2">{busy === l.child_id ? "Opening…" : <>Open record <ArrowRight className="w-4 h-4" /></>}</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {pending.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold text-slate-700">Waiting for confirmation</h2>
              <div className="card divide-y divide-slate-100 p-0">
                {pending.map((l) => (
                  <div key={l.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <Clock className="w-4 h-4 text-amber-500" />
                    <div className="min-w-0 flex-1 text-sm"><span className="font-medium">{l.first_name} {l.last_name}</span> <span className="text-slate-500">· asked {fmtDate(l.requested_at)} · bring the ID cards to a registration desk</span></div>
                    <button onClick={() => remove(l.id)} disabled={busy === l.id} className="text-xs text-slate-500 hover:text-red-600">Cancel</button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {other.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold text-slate-700">Past links</h2>
              <div className="card divide-y divide-slate-100 p-0">
                {other.map((l) => (
                  <div key={l.id} className="flex items-center gap-3 px-5 py-3 text-sm text-slate-600">
                    <span className="flex-1">{l.first_name} {l.last_name}</span>
                    <Pill tone={l.adult ? "slate" : "red"}>{l.adult ? "Now 18, manages their own record" : "Not confirmed"}</Pill>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
