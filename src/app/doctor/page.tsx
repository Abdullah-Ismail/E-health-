"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { format, isToday, isFuture } from "date-fns";
import { Calendar, Users, Video, MapPin, Clock, ChevronRight, CheckCircle2, Pill } from "lucide-react";

interface Appt {
  id: string; patient_id: string; patient_first_name: string; patient_last_name: string;
  type: string; status: string; scheduled_at: string; reason: string;
  checked_in_at: string | null; queue_number: number | null; triage_level: string | null; encounter_type: string | null;
}

export default function DoctorOverview() {
  const [appts, setAppts] = useState<Appt[]>([]);
  const [patientCount, setPatientCount] = useState(0);
  const [refillCount, setRefillCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/doctor/appointments").then(r => r.json()),
      fetch("/api/doctor/patients").then(r => r.json()),
      fetch("/api/doctor/refills?status=pending").then(r => r.json()).catch(() => ({ success: false })),
    ]).then(([a, p, rf]) => {
      if (a.success) setAppts(a.data);
      if (p.success) setPatientCount(p.data.length);
      if (rf.success) setRefillCount(rf.data.length);
    }).finally(() => setLoading(false));
  }, []);

  const today = appts.filter(a => isToday(new Date(a.scheduled_at)) && a.status !== "cancelled");
  const upcoming = appts.filter(a => isFuture(new Date(a.scheduled_at)) && !isToday(new Date(a.scheduled_at)) && a.status !== "cancelled").slice(0, 5);
  const pending = appts.filter(a => a.status === "pending").length;

  if (loading) return <div className="p-8 text-slate-400 text-sm">Loading your schedule…</div>;

  return (
    <div className="p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Good to see you</h1>
        <p className="text-slate-500 text-sm mt-1">Here's what's on your schedule</p>
      </div>

      {refillCount > 0 && (
        <Link href="/doctor/refills"
          className="card flex items-center gap-3 border-amber-200 bg-amber-50 hover:shadow-md transition">
          <Pill className="w-5 h-5 text-amber-600" />
          <span className="flex-1 text-sm text-amber-900">
            {refillCount} medication refill request{refillCount !== 1 ? "s are" : " is"} waiting for your decision
          </span>
          <ChevronRight className="w-4 h-4 text-amber-500" />
        </Link>
      )}

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Today's visits",     value: today.length,     icon: Calendar,     color: "text-blue-600",  bg: "bg-blue-50" },
          { label: "Total patients",      value: patientCount,     icon: Users,        color: "text-health-600",bg: "bg-health-50" },
          { label: "Pending confirmations", value: pending,        icon: Clock,        color: "text-amber-600", bg: "bg-amber-50" },
          { label: "Upcoming this week",  value: upcoming.length,  icon: CheckCircle2, color: "text-purple-600",bg: "bg-purple-50" },
        ].map(k => (
          <div key={k.label} className="card flex items-center gap-4">
            <div className={`rounded-xl p-3 ${k.bg}`}><k.icon className={`w-5 h-5 ${k.color}`} /></div>
            <div>
              <div className="text-2xl font-bold text-slate-900">{k.value}</div>
              <div className="text-xs text-slate-500">{k.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Today's schedule */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold text-slate-900">Today's schedule</h2>
          <Link href="/doctor/schedule" className="text-xs text-blue-600 hover:underline flex items-center gap-1">
            View full schedule <ChevronRight className="w-3 h-3" />
          </Link>
        </div>
        {today.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center">No visits scheduled for today.</p>
        ) : (
          <div className="space-y-3">
            {today.sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)).map(a => (
              <Link key={a.id} href={`/doctor/patients/${a.patient_id}`}
                className="flex items-center gap-4 rounded-xl border border-slate-100 p-3 hover:border-blue-200 hover:bg-blue-50/30 transition">
                <div className={`rounded-lg p-2 ${a.type === "telemedicine" ? "bg-blue-50" : "bg-health-50"}`}>
                  {a.type === "telemedicine" ? <Video className="w-4 h-4 text-blue-600" /> : <MapPin className="w-4 h-4 text-health-600" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-slate-900 text-sm">{a.patient_first_name} {a.patient_last_name}</div>
                  <div className="text-xs text-slate-500 truncate">{a.reason}</div>
                </div>
                {a.queue_number != null && (
                  <span title={a.triage_level ? `Triage ${a.triage_level}` : "Queue number from the registration desk"}
                    className={`text-xs font-bold rounded-md px-2 py-0.5 shrink-0 ${a.triage_level === "red" ? "bg-red-600 text-white" :
                      a.triage_level === "yellow" ? "bg-amber-400 text-amber-950" : a.triage_level === "green" ? "bg-emerald-600 text-white" : "bg-indigo-100 text-indigo-700"}`}>
                    No. {a.queue_number}
                  </span>
                )}
                {a.checked_in_at && <span className="text-[11px] text-emerald-700 shrink-0">arrived</span>}
                <div className="text-sm font-medium text-slate-700 shrink-0">{format(new Date(a.scheduled_at), "HH:mm")}</div>
                <span className={`text-xs rounded-full px-2 py-0.5 shrink-0 ${
                  a.status === "confirmed" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}>
                  {a.status}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
