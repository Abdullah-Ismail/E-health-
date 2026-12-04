"use client";
import { useCallback, useEffect, useState } from "react";
import { Baby, Search, CheckCircle2, XCircle } from "lucide-react";
import { format } from "date-fns";

interface Req {
  id: string; relationship: string; status: string; requested_at: string; verified_at: string | null;
  guardian_name: string; guardian_national_id: string; guardian_gender: string;
  child_name: string; child_national_id: string; child_dob: string; child_age: number; other_guardians: string | null;
}
const REL: Record<string, string> = { father: "Father", mother: "Mother", legal_guardian: "Legal guardian" };

export default function HospitalFamilyPage() {
  const [tab, setTab] = useState<"pending" | "verified">("pending");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Req[] | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState("");

  const load = useCallback(() => {
    const qs = new URLSearchParams({ status: tab });
    if (q.replace(/\D/g, "").length === 12) qs.set("q", q.replace(/\D/g, ""));
    fetch(`/api/hospital/family-links?${qs}`).then((r) => r.json()).then((d) => setRows(d.success ? d.data : []));
  }, [tab, q]);
  useEffect(() => { load(); }, [load]);

  async function decide(id: string, action: "verify" | "reject") {
    const note = action === "reject" ? window.prompt("Why can't this be confirmed? (shown to the parent)") ?? undefined : undefined;
    const d = await fetch(`/api/hospital/family-links/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, documentsChecked: !!checked[id], note }),
    }).then((r) => r.json());
    setMsg(d.success ? (action === "verify" ? "Confirmed. The parent was notified and can now open the child's record." : "Declined. The parent was notified.") : d.error);
    load();
  }

  return (
    <div className="p-8 max-w-5xl">
      <div className="mb-6 flex items-start gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Baby className="w-5 h-5" /></span>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Family links</h1>
          <p className="text-sm text-slate-500">Parents ask in the patient app to see their children&apos;s records. Confirm here after checking the national cards (or a court guardianship order).</p>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-sm">
          {(["pending", "verified"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3 py-1.5 ${tab === t ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
              {t === "pending" ? "Waiting" : "Confirmed here"}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="absolute start-3 top-2.5 w-4 h-4 text-slate-400" />
          <input className="input ps-9 w-72" placeholder="Parent's or child's national ID" value={q} onChange={(e) => setQ(e.target.value)} inputMode="numeric" />
        </div>
      </div>
      {msg && <div className="mb-4 rounded-xl bg-indigo-50 p-3 text-sm text-indigo-800">{msg}</div>}

      {!rows ? <div className="card text-sm text-slate-500">Loading…</div> : rows.length === 0 ? (
        <div className="card text-sm text-slate-500">{tab === "pending" ? "No requests waiting." : "No links confirmed at this facility yet."}</div>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.id} className="card p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Parent / guardian · {REL[r.relationship]}</div>
                  <div className="font-medium text-slate-900">{r.guardian_name}</div>
                  <div className="font-mono text-sm text-slate-600">{r.guardian_national_id}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Child</div>
                  <div className="font-medium text-slate-900">{r.child_name} <span className="text-sm font-normal text-slate-500">· {r.child_age} years, born {format(new Date(r.child_dob), "d MMM yyyy")}</span></div>
                  <div className="font-mono text-sm text-slate-600">{r.child_national_id}</div>
                  {r.other_guardians && <div className="mt-1 text-xs text-slate-500">Already linked: {r.other_guardians}</div>}
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
                <span className="text-xs text-slate-400">Asked {format(new Date(r.requested_at), "d MMM yyyy, HH:mm")}</span>
                {tab === "pending" ? (
                  <>
                    <label className="ms-auto flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={!!checked[r.id]} onChange={(e) => setChecked({ ...checked, [r.id]: e.target.checked })} className="h-4 w-4 rounded border-slate-300" />
                      I checked both national cards (or the guardianship order)
                    </label>
                    <button onClick={() => decide(r.id, "reject")} className="btn-secondary py-1.5"><XCircle className="w-4 h-4" /> Decline</button>
                    <button onClick={() => decide(r.id, "verify")} disabled={!checked[r.id]} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"><CheckCircle2 className="w-4 h-4" /> Confirm</button>
                  </>
                ) : <span className="ms-auto text-xs text-green-700">Confirmed {r.verified_at ? format(new Date(r.verified_at), "d MMM yyyy") : ""}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
