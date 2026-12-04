"use client";
import { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Heart, Eye, EyeOff, Smartphone, KeyRound, ArrowLeft } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import LanguageSwitcher from "@/components/LanguageSwitcher";

type Mode = "password" | "sms";
interface CodeStep { otpId: string; maskedPhone: string; devCode?: string; purpose: "login" | "two_factor" }

const inputCls = "w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-health-400 focus:ring-1 focus:ring-health-400";

function LoginForm() {
  const router = useRouter();
  const t = useT();
  const searchParams = useSearchParams();
  const redirect = searchParams.get("redirect");
  const [mode, setMode] = useState<Mode>("password");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ email: "", password: "", rememberMe: false });
  const [identifier, setIdentifier] = useState("");
  const [step, setStep] = useState<CodeStep | null>(null);
  const [code, setCode] = useState("");

  function goHome(role?: string) {
    const home = role === "doctor" ? "/doctor" : role === "facility_admin" ? "/hospital" : role === "pharmacist" ? "/pharmacy" : "/dashboard";
    router.push(redirect && redirect.startsWith("/") && !redirect.startsWith("//") ? redirect : home);
    router.refresh();
  }

  async function post(url: string, body: unknown) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return res.json();
  }

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError("");
    try {
      const data = await post("/api/auth/login", form);
      if (!data.success) { setError(data.fields ? Object.values(data.fields).join(" · ") as string : data.error || "Login failed"); return; }
      if (data.data?.twoFactorRequired) { setStep({ ...data.data, purpose: "two_factor" }); setCode(""); return; }
      goHome(data.data?.role);
    } catch { setError("Network error. Please try again."); } finally { setLoading(false); }
  }

  async function requestCode(e?: React.FormEvent) {
    e?.preventDefault();
    setLoading(true); setError("");
    try {
      const data = await post("/api/auth/otp/request", { identifier, rememberMe: form.rememberMe });
      if (!data.success) { setError(data.error || "Could not send the code"); return; }
      setStep({ ...data.data, purpose: "login" }); setCode("");
    } catch { setError("Network error. Please try again."); } finally { setLoading(false); }
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    if (!step) return;
    setLoading(true); setError("");
    try {
      const data = await post("/api/auth/otp/verify", { otpId: step.otpId, code });
      if (!data.success) { setError(data.fields?.code || data.error || "Wrong code"); return; }
      goHome(data.data?.role);
    } catch { setError("Network error. Please try again."); } finally { setLoading(false); }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="card w-full max-w-sm">
        <div className="flex items-center gap-2 mb-8">
          <Heart className="text-health-600 w-6 h-6" />
          <span className="font-semibold text-lg flex-1">{t("app.name")}</span>
          <LanguageSwitcher compact />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mb-1">{t("login.welcome")}</h1>
        <p className="text-sm text-slate-500 mb-6">{t("login.sub")}</p>

        {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}

        {step ? (
          <form onSubmit={submitCode} className="space-y-4">
            <button type="button" onClick={() => { setStep(null); setError(""); }} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="w-4 h-4" /> {t("common.back")}</button>
            <p className="text-sm text-slate-600">
              {step.purpose === "two_factor" ? t("login.twoStepOn") : ""}{t("login.sentTo", { phone: "\u2068" + step.maskedPhone + "\u2069" })}
            </p>
            {step.devCode && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {t("login.devCode")} <b className="font-mono text-sm">{step.devCode}</b>
              </div>
            )}
            <div>
              <label htmlFor="code" className="block text-sm font-medium text-slate-700 mb-1">{t("login.code")}</label>
              <input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`${inputCls} text-center font-mono text-lg tracking-[0.5em]`} placeholder="••••••" />
            </div>
            <button type="submit" disabled={loading || code.length !== 6} className="btn-primary w-full justify-center py-3">{loading ? t("login.checking") : t("common.signIn")}</button>
            {step.purpose === "login" && <button type="button" onClick={() => requestCode()} disabled={loading} className="w-full text-center text-sm text-health-600 hover:underline">{t("login.newCode")}</button>}
          </form>
        ) : (
          <>
            <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm" role="tablist">
              <button role="tab" aria-selected={mode === "password"} onClick={() => { setMode("password"); setError(""); }}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 ${mode === "password" ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-500"}`}><KeyRound className="w-4 h-4" /> {t("login.tabPassword")}</button>
              <button role="tab" aria-selected={mode === "sms"} onClick={() => { setMode("sms"); setError(""); }}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 ${mode === "sms" ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-500"}`}><Smartphone className="w-4 h-4" /> {t("login.tabSms")}</button>
            </div>

            {mode === "password" ? (
              <form onSubmit={submitPassword} className="space-y-4">
                <div>
                  <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1">{t("login.emailOrId")}</label>
                  <input id="email" type="text" required autoComplete="username" value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className={inputCls} placeholder={t("login.emailPh")} dir="ltr" />
                </div>
                <div>
                  <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1">{t("login.password")}</label>
                  <div className="relative">
                    <input id="password" type={show ? "text" : "password"} required autoComplete="current-password" value={form.password}
                      onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} className={`${inputCls} pe-10`} placeholder="••••••••" />
                    <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}
                      className="absolute end-3 top-2.5 text-slate-400 hover:text-slate-600">{show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-600 select-none">
                  <input type="checkbox" checked={form.rememberMe} onChange={(e) => setForm((f) => ({ ...f, rememberMe: e.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-health-600 focus:ring-health-400" />
                  {t("login.remember")}
                </label>
                <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-3">{loading ? t("login.signingIn") : t("common.signIn")}</button>
              </form>
            ) : (
              <form onSubmit={requestCode} className="space-y-4">
                <div>
                  <label htmlFor="identifier" className="block text-sm font-medium text-slate-700 mb-1">{t("login.idOrMobile")}</label>
                  <input id="identifier" required inputMode="tel" value={identifier} onChange={(e) => setIdentifier(e.target.value)} className={inputCls} placeholder={t("login.idOrMobilePh")} dir="ltr" />
                  <p className="mt-1 text-xs text-slate-500">{t("login.smsHint")}</p>
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-600 select-none">
                  <input type="checkbox" checked={form.rememberMe} onChange={(e) => setForm((f) => ({ ...f, rememberMe: e.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-health-600 focus:ring-health-400" />
                  {t("login.remember")}
                </label>
                <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-3">{loading ? t("login.sending") : t("login.sendCode")}</button>
              </form>
            )}
          </>
        )}

        <p className="mt-6 text-center text-sm text-slate-500">
          {t("login.newPatient")}{" "}
          <Link href="/register" className="text-health-600 font-medium hover:underline">{t("login.createAccount")}</Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
