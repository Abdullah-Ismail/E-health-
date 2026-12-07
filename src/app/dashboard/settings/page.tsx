"use client";
import { useEffect, useRef, useState } from "react";
import { Settings, Camera, KeyRound } from "lucide-react";
import type { User } from "@/types";
import TwoStepCard from "@/components/TwoStepCard";
import AccountCard from "@/components/AccountCard";

const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

export default function SettingsPage() {
  const [user, setUser] = useState<User | null>(null);
  const [form, setForm] = useState({
    firstName: "", lastName: "", email: "", phone: "", bloodType: "",
    emergencyContactName: "", emergencyContactPhone: "",
  });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const showToast = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3500); };

  useEffect(() => {
    fetch("/api/user/profile").then(r => r.json()).then(d => {
      if (d.success) {
        setUser(d.data);
        setForm({
          firstName: d.data.firstName || "", lastName: d.data.lastName || "",
          email: d.data.email || "", phone: d.data.phone || "", bloodType: d.data.bloodType || "",
          emergencyContactName: d.data.emergencyContactName || "",
          emergencyContactPhone: d.data.emergencyContactPhone || "",
        });
      }
    });
  }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/user/profile", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    setBusy(false);
    if (data.success) showToast("Profile saved ✓");
    else showToast(data.error || Object.values(data.fields || {})[0] as string || "Save failed");
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwBusy(true);
    const res = await fetch("/api/user/password", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pw),
    });
    const data = await res.json();
    setPwBusy(false);
    if (data.success) {
      setPw({ currentPassword: "", newPassword: "", confirmPassword: "" });
      showToast("Password changed ✓");
    } else showToast(data.error || Object.values(data.fields || {})[0] as string || "Password change failed");
  }

  async function uploadAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/user/avatar", { method: "POST", body: fd });
    const data = await res.json();
    setAvatarBusy(false);
    if (data.success) {
      setUser(u => (u ? { ...u, avatarUrl: data.data.url } : u));
      showToast("Profile photo updated ✓");
    } else showToast(data.error || "Upload failed");
    e.target.value = "";
  }

  const inputCls = "w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-health-400 focus:ring-1 focus:ring-health-400";
  const field = (label: string, key: keyof typeof form, type = "text") => (
    <div>
      <label className="block text-sm font-medium text-slate-700 mb-1">{label}</label>
      <input type={type} value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} className={inputCls} />
    </div>
  );

  if (!user) return <div className="p-8 text-slate-500 text-sm">Loading your profile…</div>;

  return (
    <div className="p-8 max-w-3xl space-y-6">
      {toast && <div className="fixed top-4 end-4 z-50 rounded-xl bg-slate-900 text-white text-sm px-4 py-3 shadow-lg">{toast}</div>}

      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><Settings className="w-6 h-6 text-health-600" /> Settings</h1>
        <p className="text-slate-500 text-sm mt-1">Manage your personal information and account security</p>
      </div>

      {/* Profile photo */}
      <div className="card flex items-center gap-5">
        <div className="relative">
          {user.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatarUrl} alt="Profile" className="h-20 w-20 rounded-full object-cover border border-slate-200" />
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-health-100 text-health-800 text-xl font-bold">
              {user.firstName?.[0]}{user.lastName?.[0]}
            </div>
          )}
          <button onClick={() => fileRef.current?.click()} disabled={avatarBusy}
            className="absolute -bottom-1 -end-1 rounded-full bg-health-600 p-1.5 text-white shadow hover:bg-health-800" title="Change photo">
            <Camera className="w-3.5 h-3.5" />
          </button>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={uploadAvatar} />
        </div>
        <div>
          <div className="font-semibold text-slate-900">{user.firstName} {user.lastName}</div>
          <div className="text-sm text-slate-500">National ID: {user.nationalId}</div>
          <div className="text-xs text-slate-400 mt-1">{avatarBusy ? "Uploading…" : "PNG, JPG, or WebP · max 3MB"}</div>
        </div>
      </div>

      {/* Profile fields */}
      <form onSubmit={saveProfile} className="card space-y-4">
        <h2 className="font-semibold text-slate-900">Personal information</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {field("First name", "firstName")}
          {field("Last name", "lastName")}
          {field("Email", "email", "email")}
          {field("Phone", "phone", "tel")}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Blood type</label>
            <select value={form.bloodType} onChange={e => setForm(f => ({ ...f, bloodType: e.target.value }))} className={`${inputCls} bg-white`}>
              <option value="">Unknown</option>
              {BLOOD_TYPES.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          <div />
          {field("Emergency contact name", "emergencyContactName")}
          {field("Emergency contact phone", "emergencyContactPhone", "tel")}
        </div>
        <button type="submit" disabled={busy} className="btn-primary">{busy ? "Saving…" : "Save changes"}</button>
      </form>

      {/* Password */}
      <form onSubmit={changePassword} className="card space-y-4">
        <h2 className="font-semibold text-slate-900 flex items-center gap-2"><KeyRound className="w-4 h-4 text-health-600" /> Change password</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Current password</label>
            <input type="password" required value={pw.currentPassword} onChange={e => setPw(p => ({ ...p, currentPassword: e.target.value }))} className={inputCls} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">New password</label>
            <input type="password" required minLength={8} value={pw.newPassword} onChange={e => setPw(p => ({ ...p, newPassword: e.target.value }))} className={inputCls} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Confirm new password</label>
            <input type="password" required value={pw.confirmPassword} onChange={e => setPw(p => ({ ...p, confirmPassword: e.target.value }))} className={inputCls} />
          </div>
        </div>
        <button type="submit" disabled={pwBusy} className="btn-secondary">{pwBusy ? "Changing…" : "Change password"}</button>
      </form>

      <TwoStepCard />
      <AccountCard />
    </div>
  );
}
