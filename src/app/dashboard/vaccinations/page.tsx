"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Syringe, Download, Plus, AlertTriangle, Baby } from "lucide-react";
import { format, differenceInCalendarDays } from "date-fns";

interface VaccinationRow {
  id: string;
  vaccine_name: string;
  dose: string | null;
  administered_at: string;
  next_due_date: string | null;
  batch_number: string | null;
  administered_by: string | null;
  location: string | null;
}

export default function VaccinationsPage() {
  const [rows, setRows] = useState<VaccinationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [form, setForm] = useState({
    vaccineName: "", dose: "", administeredAt: "", nextDueDate: "",
    batchNumber: "", administeredBy: "", location: "",
  });

  const showToast = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3500); };

  const load = useCallback(async () => {
    const res = await fetch("/api/health-records/vaccinations");
    const data = await res.json();
    if (data.success) setRows(data.data);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const dueSoon = useMemo(() => rows.filter(v => {
    if (!v.next_due_date) return false;
    const days = differenceInCalendarDays(new Date(v.next_due_date), new Date());
    return days >= 0 && days <= 30;
  }), [rows]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/health-records/vaccinations", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vaccineName: form.vaccineName, dose: form.dose || undefined,
        administeredAt: form.administeredAt, nextDueDate: form.nextDueDate || undefined,
        batchNumber: form.batchNumber || undefined, administeredBy: form.administeredBy || undefined,
        location: form.location || undefined,
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (data.success) {
      setShowForm(false);
      setForm({ vaccineName: "", dose: "", administeredAt: "", nextDueDate: "", batchNumber: "", administeredBy: "", location: "" });
      showToast("Vaccination recorded");
      load();
    } else showToast(data.error || "Failed to save");
  }

  const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-health-400 focus:ring-1 focus:ring-health-400";

  if (loading) return <div className="p-8 text-slate-500 text-sm">Loading vaccinations…</div>;

  return (
    <div className="p-8 space-y-6">
      {toast && <div className="fixed top-4 end-4 z-50 rounded-xl bg-slate-900 text-white text-sm px-4 py-3 shadow-lg">{toast}</div>}

      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Vaccinations</h1>
          <p className="text-slate-500 text-sm mt-1">Your full immunization history</p>
        </div>
        <div className="flex gap-2">
          <Link href="/dashboard/growth" className="btn-secondary text-sm"><Baby className="w-4 h-4" /> Growth chart</Link>
          <button onClick={() => setShowForm(s => !s)} className="btn-secondary text-sm">
            <Plus className="w-4 h-4" /> Add record
          </button>
          <a href="/api/health-records/vaccinations/certificate" className="btn-primary text-sm">
            <Download className="w-4 h-4" /> Download certificate
          </a>
        </div>
      </div>

      {dueSoon.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span className="text-sm font-semibold text-amber-800">Vaccinations due soon</span>
          </div>
          <ul className="text-sm text-amber-800 list-disc ps-9">
            {dueSoon.map(v => (
              <li key={v.id}>
                {v.vaccine_name} — due {format(new Date(v.next_due_date!), "d MMM yyyy")}
              </li>
            ))}
          </ul>
        </div>
      )}

      {showForm && (
        <form onSubmit={submit} className="card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="sm:col-span-2 lg:col-span-3 font-semibold text-slate-900 text-sm">New vaccination record</div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Vaccine name *</label>
            <input required value={form.vaccineName} onChange={e => setForm(f => ({ ...f, vaccineName: e.target.value }))} className={inputCls} placeholder="e.g. Influenza (Flu)" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Dose</label>
            <input value={form.dose} onChange={e => setForm(f => ({ ...f, dose: e.target.value }))} className={inputCls} placeholder="e.g. 1st dose / booster" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Date administered *</label>
            <input required type="date" value={form.administeredAt} onChange={e => setForm(f => ({ ...f, administeredAt: e.target.value }))} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Next due date</label>
            <input type="date" value={form.nextDueDate} onChange={e => setForm(f => ({ ...f, nextDueDate: e.target.value }))} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Batch number</label>
            <input value={form.batchNumber} onChange={e => setForm(f => ({ ...f, batchNumber: e.target.value }))} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Administered by</label>
            <input value={form.administeredBy} onChange={e => setForm(f => ({ ...f, administeredBy: e.target.value }))} className={inputCls} placeholder="Clinic / nurse" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Location</label>
            <input value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} className={inputCls} placeholder="Facility name" />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <button type="submit" disabled={busy} className="btn-primary text-sm">{busy ? "Saving…" : "Save record"}</button>
          </div>
        </form>
      )}

      <div className="card">
        <div className="flex items-center gap-2 mb-4">
          <Syringe className="w-5 h-5 text-health-600" />
          <h2 className="font-semibold text-slate-900">Immunization history</h2>
        </div>
        {rows.length === 0 ? <p className="text-sm text-slate-500">No vaccinations recorded yet.</p> : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="text-start py-2 text-slate-500 font-medium">Vaccine</th>
                <th className="text-start py-2 text-slate-500 font-medium">Dose</th>
                <th className="text-start py-2 text-slate-500 font-medium">Date</th>
                <th className="text-start py-2 text-slate-500 font-medium">Batch</th>
                <th className="text-start py-2 text-slate-500 font-medium">Facility</th>
                <th className="text-start py-2 text-slate-500 font-medium">Next due</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(v => (
                <tr key={v.id} className="border-b border-slate-50 hover:bg-slate-50">
                  <td className="py-3 font-medium text-slate-900">{v.vaccine_name}</td>
                  <td className="py-3 text-slate-600">{v.dose || "—"}</td>
                  <td className="py-3 text-slate-500">{format(new Date(v.administered_at), "d MMM yyyy")}</td>
                  <td className="py-3 font-mono text-xs text-slate-500">{v.batch_number || "—"}</td>
                  <td className="py-3 text-slate-500">{v.location || v.administered_by || "—"}</td>
                  <td className="py-3 text-slate-500">{v.next_due_date ? format(new Date(v.next_due_date), "d MMM yyyy") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
