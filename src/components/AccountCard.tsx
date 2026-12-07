"use client";
import { useState } from "react";
import { LogOut, PauseCircle, XCircle } from "lucide-react";

/** Settings: log out from all devices, deactivate or close the account (both need an SMS code). */
export default function AccountCard() {
  const [action, setAction] = useState<"deactivate" | "close" | null>(null);
  const [otp, setOtp] = useState<{ otpId: string; maskedPhone: string; devCode?: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const post = (body: object) => fetch("/api/user/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

  async function logoutAll() {
    setBusy(true);
    const d = await fetch("/api/user/sessions", { method: "DELETE" }).then((r) => r.json());
    setBusy(false); setMsg(d.success ? d.message : d.error);
  }
  async function start(a: "deactivate" | "close") {
    setAction(a); setBusy(true); setMsg(""); setCode("");
    const d = await post({ step: "request" });
    setBusy(false);
    if (d.success) setOtp(d.data); else { setMsg(d.error); setAction(null); }
  }
  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!otp || !action) return;
    setBusy(true);
    const d = await post({ step: "confirm", action, otpId: otp.otpId, code });
    setBusy(false);
    if (d.success) { alertAndLeave(d.message); } else setMsg(d.error);
  }
  function alertAndLeave(m: string) {
    setMsg(m);
    setTimeout(() => { window.location.href = "/login"; }, 2500);
  }

  return (
    <section className="card space-y-4">
      <h2 className="font-semibold text-slate-900">Account</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Lost a phone or used a shared computer? End every other session at once.</p>
        <button className="btn-secondary" onClick={logoutAll} disabled={busy}><LogOut className="w-4 h-4" /> Log out from all devices</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center gap-2 font-medium text-slate-900"><PauseCircle className="w-4 h-4 text-amber-600" /> Deactivate</div>
          <p className="mt-1 text-sm text-slate-600">Nobody can open your record except in an emergency, and your shared links pause. Sign in with an SMS code to turn it back on.</p>
          <button className="mt-3 text-sm font-medium text-amber-700 hover:underline" onClick={() => start("deactivate")} disabled={busy}>Deactivate my account</button>
        </div>
        <div className="rounded-2xl border border-red-200 p-4">
          <div className="flex items-center gap-2 font-medium text-slate-900"><XCircle className="w-4 h-4 text-red-600" /> Close</div>
          <p className="mt-1 text-sm text-slate-600">Like deactivating, but you cannot sign in and all your shares end. Hospitals still add results, because the national record is kept. Reopen it at any registration desk with your ID card.</p>
          <button className="mt-3 text-sm font-medium text-red-700 hover:underline" onClick={() => start("close")} disabled={busy}>Close my account</button>
        </div>
      </div>
      {otp && action && (
        <form onSubmit={confirm} className="space-y-2 rounded-2xl bg-slate-50 p-4">
          <p className="text-sm text-slate-700">To {action === "close" ? "close" : "deactivate"} your account, type the code we sent to {otp.maskedPhone}.</p>
          {otp.devCode && <p className="text-xs text-amber-800">Development mode, no SMS provider set up. Your code is <b>{otp.devCode}</b></p>}
          <div className="flex flex-wrap gap-2">
            <input className="input w-40 tracking-[0.3em]" inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="Code" />
            <button className={action === "close" ? "btn-primary bg-red-600 hover:bg-red-700" : "btn-primary"} disabled={busy || code.length !== 6}>
              {action === "close" ? "Close my account" : "Deactivate my account"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => { setOtp(null); setAction(null); }}>Cancel</button>
          </div>
        </form>
      )}
      {msg && <p className="text-sm text-slate-600">{msg}</p>}
    </section>
  );
}
