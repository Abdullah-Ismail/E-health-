"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { format, addDays } from "date-fns";
import { ChevronLeft, ChevronRight, Siren, BedDouble, Stethoscope, Video, FlaskConical, ScanLine } from "lucide-react";

interface Visit {
  id: string; patient_id: string; scheduled_at: string; status: string; reason: string; encounter_type: string | null; type: string;
  checked_in_at: string | null; queue_number: number | null; triage_level: string | null; first_name: string; last_name: string; gender: string; age: number;
  doctor_first_name: string; doctor_last_name: string; specialization: string; lab_count: number; imaging_count: number;
}

const ymd = (d: Date) => format(d, "yyyy-MM-dd");
const STATUS: Record<string, string> = {
  pending: "bg-amber-100 text-amber-700", confirmed: "bg-green-100 text-green-700",
  completed: "bg-slate-100 text-slate-600", cancelled: "bg-red-50 text-red-500 line-through",
};

export default function HospitalVisitsPage() {
  const [date, setDate] = useState(ymd(new Date()));
  const [items, setItems] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/hospital/visits?date=${date}`).then(r => r.json())
      .then(d => { if (d.success) setItems(d.data.items); })
      .finally(() => setLoading(false));
  }, [date]);

  const shift = (n: number) => setDate(ymd(addDays(new Date(`${date}T00:00`), n)));
  const active = items.filter(v => v.status !== "cancelled");

  return (
    <div className="p-8 max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Visits</h1>
          <p className="text-slate-500 text-sm mt-1">
            Everyone booked or checked in at your facility on {format(new Date(`${date}T00:00`), "EEEE d MMMM yyyy")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => shift(-1)} className="btn-secondary px-3" aria-label="Previous day"><ChevronLeft className="w-4 h-4" /></button>
          <input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white" />
          <button onClick={() => shift(1)} className="btn-secondary px-3" aria-label="Next day"><ChevronRight className="w-4 h-4" /></button>
          <button onClick={() => setDate(ymd(new Date()))} className="btn-secondary px-3 text-xs">Today</button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-6">
        {[
          { label: "Visits", value: active.length },
          { label: "Checked in", value: active.filter(v => v.checked_in_at).length },
          { label: "Emergency", value: active.filter(v => v.encounter_type === "emergency").length },
        ].map(k => (
          <div key={k.label} className="card py-4 text-center">
            <div className="text-2xl font-bold text-slate-900">{k.value}</div>
            <div className="text-xs text-slate-500">{k.label}</div>
          </div>
        ))}
      </div>

      <div className="card p-0 overflow-hidden">
        {loading ? <p className="p-6 text-sm text-slate-400">Loading…</p> : items.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-400">No visits on this day.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 text-start">
              <tr>
                <th className="px-4 py-3 font-medium">Time</th>
                <th className="px-4 py-3 font-medium">Patient</th>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 font-medium">Doctor</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map(v => (
                <tr key={v.id} className="border-t border-slate-100 hover:bg-indigo-50/40">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-2 text-slate-700">
                      {v.encounter_type === "emergency" ? <Siren className="w-4 h-4 text-rose-500" /> :
                        v.encounter_type === "inpatient" ? <BedDouble className="w-4 h-4 text-sky-500" /> :
                        v.type === "telemedicine" ? <Video className="w-4 h-4 text-indigo-400" /> : <Stethoscope className="w-4 h-4 text-indigo-400" />}
                      {format(new Date(v.checked_in_at ?? v.scheduled_at), "HH:mm")}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/hospital/patients/${v.patient_id}`} className="font-medium text-slate-900 hover:text-indigo-700">
                      {v.first_name} {v.last_name}
                    </Link>
                    <div className="text-xs text-slate-400 capitalize">{v.gender} · {v.age}y</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600 max-w-xs">
                    <div className="truncate">{v.reason}</div>
                    {(v.lab_count > 0 || v.imaging_count > 0) && (
                      <div className="flex gap-2 text-[11px] text-slate-400 mt-0.5">
                        {v.lab_count > 0 && <span className="flex items-center gap-0.5"><FlaskConical className="w-3 h-3" />{v.lab_count}</span>}
                        {v.imaging_count > 0 && <span className="flex items-center gap-0.5"><ScanLine className="w-3 h-3" />{v.imaging_count}</span>}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">Dr. {v.doctor_last_name}<div className="text-xs text-slate-400">{v.specialization}</div></td>
                  <td className="px-4 py-3">
                    <span className={`text-xs rounded-full px-2 py-0.5 ${STATUS[v.status] || "bg-slate-100"}`}>{v.status}</span>
                    {v.checked_in_at && <div className="text-[11px] text-emerald-700 mt-0.5">Arrived {format(new Date(v.checked_in_at), "HH:mm")}{v.queue_number ? ` · No. ${v.queue_number}` : ""}</div>}
                    {v.triage_level && <div className={`text-[11px] font-medium ${v.triage_level === "red" ? "text-red-600" : v.triage_level === "yellow" ? "text-amber-600" : "text-emerald-600"}`}>Triage {v.triage_level}</div>}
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
