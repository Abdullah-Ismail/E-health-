"use client";
import { useCallback, useEffect, useState } from "react";
import { UserPlus, X, KeyRound, Power } from "lucide-react";

interface Doctor {
  id: string; specialization: string; license_number: string; is_active: boolean; experience_years: number | null;
  first_name: string; last_name: string; gender: string; email: string; phone: string;
  today: number; last_30_days: number; upcoming: number; registered_patients: number;
}

const blank = { firstName: "", lastName: "", gender: "male", dateOfBirth: "", nationalId: "", email: "", phone: "", specialization: "", licenseNumber: "" };
const input = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400 bg-white mt-1";

export default function HospitalDoctorsPage() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ email: string; tempPassword: string } | null>(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    fetch("/api/hospital/doctors").then(r => r.json()).then(d => { if (d.success) setDoctors(d.data); }).finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError("");
    const d = await fetch("/api/hospital/doctors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) })
      .then(r => r.json()).catch(() => ({ success: false, error: "Network error" }));
    setSaving(false);
    if (!d.success) { setError(d.fields ? Object.entries(d.fields).map(([k, v]) => `${k}: ${v}`).join(" · ") : d.error); return; }
    setCreated({ email: d.data.email, tempPassword: d.data.tempPassword });
    setForm(blank); setShowForm(false); load();
  }

  async function toggle(doc: Doctor) {
    setBusy(doc.id);
    const d = await fetch(`/api/hospital/doctors/${doc.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: !doc.is_active }) })
      .then(r => r.json()).catch(() => ({ success: false }));
    setBusy("");
    if (d.success) load();
  }

  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="p-8 max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Doctors</h1>
          <p className="text-slate-500 text-sm mt-1">Your facility&apos;s medical staff and their workload. Deactivating a doctor stops new bookings and sign-in; their records stay.</p>
        </div>
        <button onClick={() => { setShowForm(true); setCreated(null); setError(""); }} className="btn-primary bg-indigo-600 hover:bg-indigo-700 focus:ring-indigo-400">
          <UserPlus className="w-4 h-4" /> Add doctor
        </button>
      </div>

      {created && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-start gap-2">
          <KeyRound className="w-4 h-4 mt-0.5" />
          <div>Doctor added. Give them these sign-in details; the temporary password is shown only once:
            <div className="font-mono mt-1">{created.email} · {created.tempPassword}</div>
          </div>
          <button onClick={() => setCreated(null)} className="ml-auto text-emerald-500" aria-label="Dismiss"><X className="w-4 h-4" /></button>
        </div>
      )}

      {showForm && (
        <form onSubmit={add} className="card border-indigo-200 space-y-4">
          <div className="flex items-center">
            <h2 className="font-semibold text-slate-900">Add a doctor</h2>
            <button type="button" onClick={() => setShowForm(false)} className="ml-auto text-slate-400" aria-label="Close"><X className="w-5 h-5" /></button>
          </div>
          <div className="grid md:grid-cols-3 gap-3">
            <label className="text-xs text-slate-500">First name<input required value={form.firstName} onChange={set("firstName")} className={input} /></label>
            <label className="text-xs text-slate-500">Last name<input required value={form.lastName} onChange={set("lastName")} className={input} /></label>
            <label className="text-xs text-slate-500">Sex
              <select value={form.gender} onChange={set("gender")} className={input}><option value="male">Male</option><option value="female">Female</option></select>
            </label>
            <label className="text-xs text-slate-500">Date of birth<input required type="date" value={form.dateOfBirth} onChange={set("dateOfBirth")} className={input} /></label>
            <label className="text-xs text-slate-500">National ID (12 digits)<input required inputMode="numeric" value={form.nationalId} onChange={set("nationalId")} className={input + " font-mono"} /></label>
            <label className="text-xs text-slate-500">Phone<input required placeholder="+964 770 …" value={form.phone} onChange={set("phone")} className={input} /></label>
            <label className="text-xs text-slate-500">Email (sign-in)<input required type="email" value={form.email} onChange={set("email")} className={input} /></label>
            <label className="text-xs text-slate-500">Specialization<input required list="specs" value={form.specialization} onChange={set("specialization")} className={input} /></label>
            <label className="text-xs text-slate-500">MoH licence number<input required value={form.licenseNumber} onChange={set("licenseNumber")} className={input} /></label>
            <datalist id="specs">
              {["Emergency Medicine", "Internal Medicine", "General Surgery", "Orthopedics", "Pediatrics", "Obstetrics & Gynecology", "Cardiology", "Radiology", "Anesthesiology", "Family Medicine"].map(s => <option key={s} value={s} />)}
            </datalist>
          </div>
          {error && <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</div>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary bg-indigo-600 hover:bg-indigo-700 focus:ring-indigo-400">{saving ? "Adding…" : "Add doctor"}</button>
          </div>
        </form>
      )}

      <div className="card p-0 overflow-hidden">
        {loading ? <p className="p-6 text-sm text-slate-400">Loading…</p> : doctors.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-400">No doctors yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 text-left">
              <tr>
                <th className="px-4 py-3 font-medium">Doctor</th>
                <th className="px-4 py-3 font-medium">Specialization</th>
                <th className="px-4 py-3 font-medium text-right">Today</th>
                <th className="px-4 py-3 font-medium text-right">Last 30 days</th>
                <th className="px-4 py-3 font-medium text-right">Upcoming</th>
                <th className="px-4 py-3 font-medium text-right">Registered patients</th>
                <th className="px-4 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {doctors.map(d => (
                <tr key={d.id} className={`border-t border-slate-100 ${d.is_active ? "" : "opacity-50"}`}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">Dr. {d.first_name} {d.last_name}</div>
                    <div className="text-xs text-slate-400">{d.email} · licence {d.license_number}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{d.specialization}</td>
                  <td className="px-4 py-3 text-right">{d.today}</td>
                  <td className="px-4 py-3 text-right">{d.last_30_days}</td>
                  <td className="px-4 py-3 text-right">{d.upcoming}</td>
                  <td className="px-4 py-3 text-right">{d.registered_patients || "—"}</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => toggle(d)} disabled={busy === d.id}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition ${d.is_active ? "border-slate-200 text-slate-600 hover:border-red-300 hover:text-red-600" : "border-emerald-300 text-emerald-700 hover:bg-emerald-50"}`}>
                      <Power className="w-3 h-3" /> {d.is_active ? "Deactivate" : "Activate"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
