"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";

/**
 * Shown instead of a protected section until the patient types the SMS code
 * (e-Nabız asks for a code before showing visits). The server decides what is locked.
 */
export default function SectionLock({ title }: { title: string }) {
  const router = useRouter();
  const [otp, setOtp] = useState<{ otpId: string; maskedPhone: string; devCode?: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function call(body: object) {
    setBusy(true); setMsg("");
    const d = await fetch("/api/privacy/unlock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
    setBusy(false);
    return d;
  }
  async function send() {
    const d = await call({ step: "request" });
    if (d.success) setOtp(d.data); else setMsg(d.error);
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!otp) return;
    const d = await call({ step: "verify", otpId: otp.otpId, code });
    if (d.success) router.refresh(); else setMsg(d.error);
  }

  return (
    <div className="mx-auto max-w-md p-4 sm:p-6 lg:p-8">
      <div className="card text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-health-50 text-health-600"><LockKeyhole className="w-6 h-6" /></span>
        <h1 className="mt-3 text-lg font-semibold text-slate-900">{title} is protected</h1>
        <p className="mt-1 text-sm text-slate-500">You asked for a code before this section opens. We send it to your mobile phone. It stays open for 15 minutes.</p>
        {!otp ? (
          <button className="btn-primary mt-5 w-full justify-center" onClick={send} disabled={busy}>{busy ? "Sending…" : "Send me a code"}</button>
        ) : (
          <form onSubmit={verify} className="mt-5 space-y-3 text-start">
            <p className="text-sm text-slate-600">We sent a 6-digit code to {otp.maskedPhone}.</p>
            {otp.devCode && <p className="rounded-xl bg-amber-50 p-2 text-xs text-amber-800">Development mode, no SMS provider set up. Your code is <b>{otp.devCode}</b></p>}
            <input className="input text-center tracking-[0.4em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="Code" />
            <button className="btn-primary w-full justify-center" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Open"}</button>
            <button type="button" className="w-full text-xs text-slate-500 hover:underline" onClick={send} disabled={busy}>Send a new code</button>
          </form>
        )}
        {msg && <p className="mt-3 text-sm text-red-600">{msg}</p>}
        <p className="mt-4 text-xs text-slate-400">Change protected sections in <Link className="underline" href="/dashboard/privacy#protection">Who can see my record</Link>.</p>
      </div>
    </div>
  );
}
