"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Share2, Link2, Copy, Check, Ban, Inbox, Plus, Eye } from "lucide-react";
import { PageHeader, Pill, fmtDate, EmptyState } from "@/components/portal-ui";

interface Share {
  id: string; recipient_label: string | null; recipient_name: string | null; patient_name?: string; categories: string[];
  data_from: string | null; data_to: string | null; mode: "temporary" | "ongoing"; expires_at: string | null;
  created_at: string; view_count: number; last_viewed_at: string | null; status: "active" | "expired" | "stopped";
}
interface Data { mine: Share[]; withMe: Share[]; categories: { id: string; label: string }[]; temporaryDays: number[] }

const STATUS_TONE = { active: "green", expired: "slate", stopped: "red" } as const;

export default function SharingPage() {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<"mine" | "withMe" | "new">("mine");
  const [toast, setToast] = useState("");
  const load = () => fetch("/api/shares").then((r) => r.json()).then((d) => d.success && setData(d.data));
  useEffect(() => { load(); }, []);
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3000); };
  const label = (id: string) => data?.categories.find((c) => c.id === id)?.label ?? id;

  async function stop(id: string) {
    const d = await fetch(`/api/shares/${id}`, { method: "DELETE" }).then((r) => r.json());
    if (d.success) { setData((x) => x && { ...x, mine: d.data.shares }); say("Share stopped"); } else say(d.error);
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={Share2} title="Sharing" subtitle="Share parts of your record with a doctor or a relative, for a few days or until you stop it">
        <button className="btn-primary" onClick={() => setTab("new")}><Plus className="w-4 h-4" /> New share</button>
      </PageHeader>

      <div className="mb-5 flex flex-wrap gap-2" role="tablist">
        {([["mine", "Shared by me"], ["withMe", "Shared with me"], ["new", "New share"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded-full border px-3.5 py-1.5 text-sm ${tab === k ? "border-health-600 bg-health-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-health-200"}`}>
            {l}{k === "withMe" && data?.withMe.length ? ` (${data.withMe.length})` : ""}
          </button>
        ))}
      </div>

      {!data ? <div className="card text-sm text-slate-500">Loading…</div> : tab === "new" ? (
        <NewShare data={data} onCreated={(shares) => { setData({ ...data, mine: shares }); }} />
      ) : tab === "mine" ? (
        data.mine.length === 0 ? <EmptyState icon={Link2} title="You have not shared anything yet" body="Create a link to show a doctor your test results, or let a relative see your medicines." /> : (
          <ul className="space-y-3">
            {data.mine.map((s) => (
              <li key={s.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-900">{s.recipient_name ? `To ${s.recipient_name}` : s.recipient_label || "Anyone with the link"}</span>
                      <Pill tone={STATUS_TONE[s.status]}>{s.status === "active" ? "Open" : s.status === "expired" ? "Expired" : "Stopped"}</Pill>
                      <Pill tone="slate">{s.mode === "ongoing" ? "Ongoing" : "Temporary"}</Pill>
                    </div>
                    <div className="mt-1 text-sm text-slate-600">{s.categories.map(label).join(", ")}</div>
                    <div className="mt-1 text-xs text-slate-500">
                      {s.data_from || s.data_to ? `Data from ${s.data_from ? fmtDate(s.data_from) : "the start"} to ${s.data_to ? fmtDate(s.data_to) : "today"}` : "All dates"}
                      {" · created "}{fmtDate(s.created_at)}
                      {s.expires_at ? ` · ${s.status === "active" ? "ends" : "ended"} ${fmtDate(s.expires_at, "d MMM yyyy, HH:mm")}` : ""}
                    </div>
                    <div className="mt-1 inline-flex items-center gap-1 text-xs text-slate-500"><Eye className="w-3.5 h-3.5" /> Opened {s.view_count} time{s.view_count === 1 ? "" : "s"}{s.last_viewed_at ? `, last ${fmtDate(s.last_viewed_at, "d MMM, HH:mm")}` : ""}</div>
                  </div>
                  {s.status === "active" && <button onClick={() => stop(s.id)} className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"><Ban className="w-3.5 h-3.5" /> Stop sharing</button>}
                </div>
              </li>
            ))}
          </ul>
        )
      ) : (
        data.withMe.length === 0 ? <EmptyState icon={Inbox} title="Nothing shared with you" body="When someone shares their record with your national ID, it shows here." /> : (
          <ul className="space-y-3">
            {data.withMe.map((s) => (
              <li key={s.id} className="card flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-slate-900">{s.patient_name}</div>
                  <div className="text-sm text-slate-600">{s.categories.map(label).join(", ")}</div>
                  <div className="text-xs text-slate-500">Shared {fmtDate(s.created_at)}{s.expires_at ? ` · until ${fmtDate(s.expires_at, "d MMM yyyy, HH:mm")}` : " · until they stop it"}</div>
                </div>
                <Link className="btn-secondary" href={`/share/r/${s.id}`}><Eye className="w-4 h-4" /> Open</Link>
              </li>
            ))}
          </ul>
        )
      )}
      {toast && <div className="fixed bottom-6 end-6 rounded-xl bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
    </div>
  );
}

function NewShare({ data, onCreated }: { data: Data; onCreated: (shares: Share[]) => void }) {
  const [cats, setCats] = useState<string[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [mode, setMode] = useState<"temporary" | "ongoing">("temporary");
  const [days, setDays] = useState(3);
  const [who, setWho] = useState<"link" | "account">("link");
  const [labelText, setLabelText] = useState("");
  const [nid, setNid] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<{ link: string | null; message: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const toggle = (id: string) => setCats((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const d = await fetch("/api/shares", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categories: cats, dataFrom: from || null, dataTo: to || null, mode, ...(mode === "temporary" ? { days } : {}),
        ...(who === "link" ? { recipientLabel: labelText || undefined } : { recipientNationalId: nid }),
      }),
    }).then((r) => r.json());
    setBusy(false);
    if (!d.success) { setErr(d.fields ? Object.values(d.fields).join(" ") : d.error); return; }
    setResult({ link: d.data.link, message: d.message });
    onCreated(d.data.shares);
  }

  if (result) {
    return (
      <div className="card space-y-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900"><Check className="w-4 h-4 text-health-600" /> {result.message}</h2>
        {result.link && (
          <div className="flex flex-wrap items-center gap-2">
            <input readOnly className="input min-w-0 flex-1 font-mono text-xs" value={result.link} onFocus={(e) => e.target.select()} aria-label="Share link" />
            <button className="btn-secondary" onClick={() => { navigator.clipboard?.writeText(result.link!); setCopied(true); }}>
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
        )}
        <p className="text-sm text-slate-500">You can see each time it is opened, and stop it at any time from Shared by me.</p>
        <button className="btn-secondary" onClick={() => { setResult(null); setCats([]); setCopied(false); }}>Share something else</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="card space-y-5">
      <fieldset>
        <legend className="font-semibold text-slate-900">What to share</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="text-xs text-health-700 hover:underline" onClick={() => setCats(cats.length === data.categories.length ? [] : data.categories.map((c) => c.id))}>
            {cats.length === data.categories.length ? "Clear all" : "Select all"}
          </button>
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {data.categories.map((c) => (
            <label key={c.id} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${cats.includes(c.id) ? "border-health-500 bg-health-50" : "border-slate-200"}`}>
              <input type="checkbox" checked={cats.includes(c.id)} onChange={() => toggle(c.id)} /> {c.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-semibold text-slate-900">Which dates</legend>
        <p className="text-sm text-slate-500">Leave empty to share everything. Allergies and current medicines are always included when chosen.</p>
        <div className="mt-2 flex flex-wrap gap-3">
          <div><label className="label" htmlFor="sh-from">From</label><input id="sh-from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label className="label" htmlFor="sh-to">To</label><input id="sh-to" type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-semibold text-slate-900">For how long</legend>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2"><input type="radio" checked={mode === "temporary"} onChange={() => setMode("temporary")} /> Temporary</label>
          {mode === "temporary" && (
            <select className="input w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Days">
              {data.temporaryDays.map((d) => <option key={d} value={d}>{d} day{d === 1 ? "" : "s"}</option>)}
            </select>
          )}
          <label className="flex items-center gap-2"><input type="radio" checked={mode === "ongoing"} onChange={() => setMode("ongoing")} /> Ongoing, until I stop it</label>
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-semibold text-slate-900">With whom</legend>
        <div className="mt-2 flex flex-wrap gap-3 text-sm">
          <label className="flex items-center gap-2"><input type="radio" checked={who === "link"} onChange={() => setWho("link")} /> Anyone I give the link to</label>
          <label className="flex items-center gap-2"><input type="radio" checked={who === "account"} onChange={() => setWho("account")} /> One person with an eHealth account</label>
        </div>
        {who === "link" ? (
          <div className="mt-2"><label className="label" htmlFor="sh-label">Note for yourself (optional)</label>
            <input id="sh-label" className="input" maxLength={120} placeholder="e.g. Dr. Karim, private clinic" value={labelText} onChange={(e) => setLabelText(e.target.value)} /></div>
        ) : (
          <div className="mt-2"><label className="label" htmlFor="sh-nid">Their national ID</label>
            <input id="sh-nid" className="input" inputMode="numeric" maxLength={12} required value={nid} onChange={(e) => setNid(e.target.value.replace(/\D/g, ""))} />
            <p className="mt-1 text-xs text-slate-500">It appears under their Shared with me and opens only when they are signed in.</p></div>
        )}
      </fieldset>

      {err && <p className="text-sm text-red-600">{err}</p>}
      <button className="btn-primary" disabled={busy || cats.length === 0}>{busy ? "Creating…" : who === "link" ? "Create link" : "Share"}</button>
    </form>
  );
}
