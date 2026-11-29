"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { Video, MapPin, Check, X, CheckCheck } from "lucide-react";

interface Appt {
  id: string; patient_id: string; patient_first_name: string; patient_last_name: string;
  type: string; status: string; scheduled_at: string; reason: string; patient_phone: string;
}

const TABS = ["upcoming", "pending", "completed", "cancelled", "all"] as const;

export default function SchedulePage() {
  const [appts, setAppts] = useState<Appt[]>([]);
  const [tab, setTab] = useState<typeof TABS[number]>("upcoming");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  function load() {
    fetch("/api/doctor/appointments").then(r => r.json())
      .then(d => { if (d.success) setAppts(d.data); })
      .finally(() => setLoading(false));
  }
  useEffect(load, []);

  async function updateStatus(id: string, status: string) {
    setBusyId(id);
    const res = await fetch(`/api/doctor/appointments/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    setBusyId(null);
    if (data.success) load();
    else alert(data.error || "Failed to update");
  }

  const now = Date.now();
  const filtered = appts.filter(a => {
    const upcoming = new Date(a.scheduled_at).getTime() > now && a.status !== "cancelled" && a.status !== "completed";
    if (tab === "upcoming") return upcoming;
    if (tab === "pending") return a.status === "pending";
    if (tab === "completed") return a.status === "completed";
    if (tab === "cancelled") return a.status === "cancelled";
    return true;
  }).sort((a, b) => tab === "upcoming" || tab === "pending"
    ? a.scheduled_at.localeCompare(b.scheduled_at)
    : b.scheduled_at.localeCompare(a.scheduled_at));

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Schedule</h1>
        <p className="text-slate-500 text-sm mt-1">Manage your appointments</p>
      </div>

      <div className="flex gap-1 mb-5 bg-slate-100 rounded-xl p-1 w-fit">
        {TABS.map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-lg text-sm font-medium capitalize transition ${
              tab === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
            {t}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : filtered.length === 0 ? (
        <div className="card text-center text-slate-400 py-10 text-sm">No {tab} appointments.</div>
      ) : (
        <div className="space-y-3">
          {filtered.map(a => (
            <div key={a.id} className="card flex items-center gap-4">
              <div className={`rounded-xl p-3 ${a.type === "telemedicine" ? "bg-blue-50" : "bg-health-50"}`}>
                {a.type === "telemedicine" ? <Video className="w-5 h-5 text-blue-600" /> : <MapPin className="w-5 h-5 text-health-600" />}
              </div>
              <div className="flex-1 min-w-0">
                <Link href={`/doctor/patients/${a.patient_id}`} className="font-semibold text-slate-900 hover:text-blue-600 transition">
                  {a.patient_first_name} {a.patient_last_name}
                </Link>
                <div className="text-sm text-slate-500 truncate">{a.reason}</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {format(new Date(a.scheduled_at), "EEE d MMM yyyy 'at' HH:mm")} · {a.patient_phone}
                </div>
              </div>
              <span className={`text-xs rounded-full px-2.5 py-1 shrink-0 font-medium ${
                a.status === "confirmed" ? "bg-green-100 text-green-700" :
                a.status === "pending"   ? "bg-amber-100 text-amber-700" :
                a.status === "completed" ? "bg-slate-100 text-slate-600" : "bg-red-100 text-red-700"}`}>
                {a.status}
              </span>
              <div className="flex gap-1.5 shrink-0">
                {a.status === "pending" && (
                  <button disabled={busyId === a.id} onClick={() => updateStatus(a.id, "confirmed")}
                    className="rounded-lg bg-green-50 text-green-700 p-2 hover:bg-green-100 transition disabled:opacity-50" title="Confirm">
                    <Check className="w-4 h-4" />
                  </button>
                )}
                {(a.status === "pending" || a.status === "confirmed") && (
                  <>
                    <button disabled={busyId === a.id} onClick={() => updateStatus(a.id, "completed")}
                      className="rounded-lg bg-blue-50 text-blue-700 p-2 hover:bg-blue-100 transition disabled:opacity-50" title="Mark completed">
                      <CheckCheck className="w-4 h-4" />
                    </button>
                    <button disabled={busyId === a.id} onClick={() => updateStatus(a.id, "cancelled")}
                      className="rounded-lg bg-red-50 text-red-700 p-2 hover:bg-red-100 transition disabled:opacity-50" title="Cancel">
                      <X className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
