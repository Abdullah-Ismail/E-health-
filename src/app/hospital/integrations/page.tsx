"use client";
import { useCallback, useEffect, useState } from "react";
import { Plug, KeyRound, Copy, Check, Trash2 } from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";

interface Client {
  id: string; name: string; key_prefix: string; scopes: string[]; created_at: string; last_used_at: string | null;
  revoked_at: string | null; created_by_name: string | null; writes: number; reads: number;
}

export default function IntegrationsPage() {
  const [data, setData] = useState<{ facilityCode: string; clients: Client[] } | null>(null);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState({ read: true, write: true });
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  const [origin, setOrigin] = useState("");

  const load = useCallback(() => {
    fetch("/api/hospital/fhir-clients").then((r) => r.json()).then((d) => d.success && setData(d.data));
  }, []);
  useEffect(() => { load(); setOrigin(window.location.origin); }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const d = await fetch("/api/hospital/fhir-clients", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, scopes: (["read", "write"] as const).filter((s) => scopes[s]) }),
    }).then((r) => r.json());
    if (!d.success) return setErr(d.error);
    setNewKey(d.data.key); setCopied(false); setName(""); load();
  }

  async function revoke(id: string) {
    if (!window.confirm("Revoke this key? The system using it will stop working immediately. Records it already sent stay in patients' records.")) return;
    await fetch(`/api/hospital/fhir-clients/${id}`, { method: "DELETE" });
    load();
  }

  const base = `${origin}/api/fhir/r4`;

  return (
    <div className="p-8 max-w-5xl">
      <div className="mb-6 flex items-start gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Plug className="w-5 h-5" /></span>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Integrations</h1>
          <p className="text-sm text-slate-500">Connect your hospital or laboratory system (HIS / LIS) with the national FHIR R4 API. Visits, test results, diagnoses, vaccinations and allergies it sends appear in the patient&apos;s national record, for the patient and for every facility that treats them.</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <form onSubmit={create} className="card p-5 space-y-3">
          <h2 className="font-semibold text-slate-900">New API key</h2>
          <div>
            <label className="label">System name</label>
            <input className="input" placeholder="e.g. Laboratory system (LIS)" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
          </div>
          <div className="flex gap-4 text-sm text-slate-700">
            <label className="flex items-center gap-2"><input type="checkbox" checked={scopes.read} onChange={(e) => setScopes({ ...scopes, read: e.target.checked })} /> Read records</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={scopes.write} onChange={(e) => setScopes({ ...scopes, write: e.target.checked })} /> Send records</label>
          </div>
          {err && <div className="text-sm text-red-600">{err}</div>}
          <button className="btn-primary" disabled={!scopes.read && !scopes.write}>Create key</button>
          {newKey && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
              <div className="mb-2 font-medium text-amber-900">Copy this key now. It will not be shown again.</div>
              <div className="flex items-center gap-2">
                <code className="flex-1 break-all rounded bg-white px-2 py-1 font-mono text-xs text-slate-800" data-testid="new-key">{newKey}</code>
                <button type="button" className="rounded-lg border border-amber-300 bg-white p-2" onClick={() => { navigator.clipboard.writeText(newKey); setCopied(true); }}>
                  {copied ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}
        </form>

        <div className="card p-5 text-sm text-slate-700 space-y-2">
          <h2 className="font-semibold text-slate-900">How it works</h2>
          <p>Base URL: <code className="font-mono text-xs">{base}</code></p>
          <p>Send the key as <code className="font-mono text-xs">Authorization: Bearer ehk_…</code>.</p>
          <ul className="list-disc ps-5 space-y-1">
            <li>Find a patient: <code className="font-mono text-xs">GET /Patient?identifier=&lt;national ID&gt;</code></li>
            <li>Register a visit first (<code className="font-mono text-xs">POST /Encounter</code>, with the doctor&apos;s licence number). This is the care relationship that lets you add records.</li>
            <li>Then send <code className="font-mono text-xs">Observation</code> (LOINC), <code className="font-mono text-xs">Condition</code> (ICD-10), <code className="font-mono text-xs">Immunization</code>, <code className="font-mono text-xs">AllergyIntolerance</code>, alone or in a Bundle.</li>
            <li>Reading a record follows the patient&apos;s privacy choices, and every read and write appears in the patient&apos;s access log.</li>
          </ul>
          <p className="text-xs text-slate-500">Hospital file numbers use the system <code className="font-mono">urn:ehealth-iq:mrn:{data?.facilityCode ?? "…"}</code>.</p>
        </div>
      </div>

      <h2 className="mt-8 mb-3 font-semibold text-slate-900">Keys</h2>
      {!data ? <div className="card text-sm text-slate-500">Loading…</div> : data.clients.length === 0 ? (
        <div className="card text-sm text-slate-500">No keys yet.</div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-2">System</th><th className="px-4 py-2">Key</th><th className="px-4 py-2">Access</th><th className="px-4 py-2">Activity</th><th className="px-4 py-2" /></tr>
            </thead>
            <tbody>
              {data.clients.map((c) => (
                <tr key={c.id} className={`border-t border-slate-100 ${c.revoked_at ? "opacity-50" : ""}`}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{c.name}</div>
                    <div className="text-xs text-slate-500">Created {format(new Date(c.created_at), "d MMM yyyy")}{c.created_by_name ? ` by ${c.created_by_name}` : ""}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">ehk_{c.key_prefix}_…</td>
                  <td className="px-4 py-3 text-xs">{c.scopes.map((s) => (s === "read" ? "Read" : "Send")).join(" + ")}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {c.writes} sent · {c.reads} read<br />
                    {c.revoked_at ? `Revoked ${format(new Date(c.revoked_at), "d MMM yyyy")}` : c.last_used_at ? `Last used ${formatDistanceToNow(new Date(c.last_used_at))} ago` : "Never used"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {!c.revoked_at && (
                      <button onClick={() => revoke(c.id)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-red-600 hover:bg-red-50"><Trash2 className="w-3.5 h-3.5" /> Revoke</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 flex items-center gap-1 text-xs text-slate-500"><KeyRound className="w-3.5 h-3.5" /> Only a fingerprint of each key is stored. A lost key cannot be recovered: revoke it and create a new one.</p>
    </div>
  );
}
