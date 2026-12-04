"use client";
import { useState } from "react";
import { Siren, Lock } from "lucide-react";

/**
 * Shown when a patient has restricted their record. A clinician can open it
 * in an emergency by giving a reason; the patient is told straight away.
 */
export default function EmergencyAccessGate({ endpoint, message, allowed, onGranted }: {
  endpoint: string; message: string; allowed: boolean; onGranted: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const d = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) })
      .then((r) => r.json()).catch(() => ({ success: false, error: "Network error" }));
    setBusy(false);
    if (d.success) onGranted(); else setErr(d.fields?.reason || d.error || "Could not open emergency access");
  }

  return (
    <div className="card max-w-xl space-y-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600"><Lock className="w-5 h-5" /></span>
        <div>
          <h2 className="font-semibold text-slate-900">This record is restricted by the patient</h2>
          <p className="mt-1 text-sm text-slate-600">{message}</p>
        </div>
      </div>
      {allowed && (
        <form onSubmit={submit} className="space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4">
          <label htmlFor="ea-reason" className="flex items-center gap-2 text-sm font-semibold text-red-800"><Siren className="w-4 h-4" /> Emergency access</label>
          <textarea id="ea-reason" value={reason} onChange={(e) => setReason(e.target.value)} required minLength={10}
            className="input min-h-[80px]" placeholder="Reason, e.g. Unconscious patient in the ER, need allergies and current medicines" />
          <p className="text-xs text-red-700">The record opens for 4 hours. Your name, facility and reason go into the patient&apos;s access log and the patient is notified now.</p>
          {err && <p className="text-sm text-red-700">{err}</p>}
          <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60">
            <Siren className="w-4 h-4" /> {busy ? "Opening…" : "Open in an emergency"}
          </button>
        </form>
      )}
    </div>
  );
}
