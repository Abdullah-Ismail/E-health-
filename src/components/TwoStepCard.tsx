"use client";
import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";

/** Settings card: turn two-step sign-in (password + SMS code) on or off. */
export default function TwoStepCard() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => { fetch("/api/user/two-factor").then((r) => r.json()).then((d) => d.success && setEnabled(d.data.enabled)); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg("");
    const d = await fetch("/api/user/two-factor", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: !enabled, password }) }).then((r) => r.json());
    setBusy(false);
    if (d.success) { setEnabled(d.data.enabled); setPassword(""); setMsg(d.message); } else setMsg(d.error);
  }

  if (enabled === null) return null;
  return (
    <form onSubmit={submit} className="card space-y-3">
      <h2 className="font-semibold text-slate-900 flex items-center gap-2"><Smartphone className="w-4 h-4 text-health-600" /> Two-step sign-in</h2>
      <p className="text-sm text-slate-600">
        {enabled ? "On. After your password we send a code to your phone, so nobody can sign in with your password alone." : "Off. Turn it on to also need a code from your phone each time you sign in with your password."}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <label className="label" htmlFor="tf-pw">Current password</label>
          <input id="tf-pw" type="password" required className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button className={enabled ? "btn-secondary" : "btn-primary"} disabled={busy}>{busy ? "Saving…" : enabled ? "Turn off" : "Turn on"}</button>
      </div>
      {msg && <p className="text-sm text-slate-600">{msg}</p>}
    </form>
  );
}
