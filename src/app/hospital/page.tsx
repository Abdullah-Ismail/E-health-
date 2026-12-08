"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid } from "recharts";
import { CalendarCheck, UserCheck, Siren, Users, Stethoscope, FlaskConical, ScanLine, Network, BedDouble, ChevronRight, Star, FileSignature } from "lucide-react";

interface Overview {
  facility: { id: string; code: string; name: string; type: string; ownership: string | null; beds: number | null; emergencyRoom: boolean };
  days: number; bucket: "day" | "week" | "month";
  today: { booked: number; checked_in: number; emergency: number; waiting: number };
  period: { visits: number; patients: number; emergency: number; admissions: number; upcoming: number };
  doctors: { active: number; total: number };
  records: { labs: number; imaging: number; diagnoses: number };
  shared: { seen: number; with_outside_records: number; outside_records: number };
  series: { bucket: string; outpatient: number; emergency: number; inpatient: number }[];
  topDiagnoses: { icd_code: string; description: string; n: number }[];
  departments: { specialization: string; doctors: number; visits: number }[];
  ratings: { average: string | null; count: number; comments: { stars: number; comment: string; created_at: string }[] };
  openReportRequests: number;
}

const RANGES = [30, 90, 365];

export default function HospitalOverview() {
  const [days, setDays] = useState(365);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    fetch(`/api/hospital/overview?days=${days}`).then(r => r.json())
      .then(d => { if (d.success) setData(d.data); else setError(d.error || "Failed to load"); })
      .catch(() => setError("Network error"));
  }, [days]);

  if (error) return <div className="p-8 text-red-500 text-sm">{error}</div>;
  if (!data) return <div className="p-8 text-slate-400 text-sm">Loading facility dashboard…</div>;

  const { facility, today, period, doctors, records, shared } = data;
  const sharePct = shared.seen ? Math.round((shared.with_outside_records / shared.seen) * 100) : 0;
  const tickFmt = (b: string) => format(new Date(`${b}T00:00`), data.bucket === "month" ? "MMM yy" : "d MMM");
  const maxDept = Math.max(1, ...data.departments.map(d => d.visits));

  return (
    <div className="p-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{facility.name}</h1>
          <p className="text-slate-500 text-sm mt-1">
            {facility.ownership === "private" ? "Private" : "Public"} {facility.type.replace("_", " ")}
            {facility.beds ? ` · ${facility.beds} beds` : ""}{facility.emergencyRoom ? " · 24h emergency department" : ""} · code {facility.code}
          </p>
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-white p-1 text-sm">
          {RANGES.map(r => (
            <button key={r} onClick={() => setDays(r)}
              className={`rounded-lg px-3 py-1.5 transition ${days === r ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
              {r === 365 ? "12 months" : `${r} days`}
            </button>
          ))}
        </div>
      </div>

      {/* Today */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Visits today", value: today.booked, icon: CalendarCheck, color: "text-indigo-600", bg: "bg-indigo-50", href: "/hospital/visits" },
          { label: "Checked in today", value: today.checked_in, icon: UserCheck, color: "text-emerald-600", bg: "bg-emerald-50", href: "/hospital/check-in" },
          { label: "Emergency today", value: today.emergency, icon: Siren, color: "text-rose-600", bg: "bg-rose-50", href: "/hospital/visits" },
          { label: "Active doctors", value: `${doctors.active}/${doctors.total}`, icon: Stethoscope, color: "text-sky-600", bg: "bg-sky-50", href: "/hospital/doctors" },
        ].map(k => (
          <Link key={k.label} href={k.href} className="card flex items-center gap-4 hover:shadow-md transition">
            <div className={`rounded-xl p-3 ${k.bg}`}><k.icon className={`w-5 h-5 ${k.color}`} /></div>
            <div>
              <div className="text-2xl font-bold text-slate-900">{k.value}</div>
              <div className="text-xs text-slate-500">{k.label}</div>
            </div>
          </Link>
        ))}
      </div>

      {/* Period numbers */}
      <div className="card">
        <h2 className="font-semibold text-slate-900 mb-4">Last {days === 365 ? "12 months" : `${days} days`}</h2>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-4 text-center">
          {[
            { label: "Visits", value: period.visits, icon: CalendarCheck },
            { label: "Patients", value: period.patients, icon: Users },
            { label: "Emergency", value: period.emergency, icon: Siren },
            { label: "Admissions", value: period.admissions, icon: BedDouble },
            { label: "Lab results", value: records.labs, icon: FlaskConical },
            { label: "Imaging reports", value: records.imaging, icon: ScanLine },
          ].map(k => (
            <div key={k.label} className="rounded-xl bg-slate-50 py-3">
              <k.icon className="w-4 h-4 text-slate-400 mx-auto mb-1" />
              <div className="text-xl font-bold text-slate-900">{k.value}</div>
              <div className="text-xs text-slate-500">{k.label}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="card">
          <h2 className="font-semibold text-slate-900 mb-1">Visits per {data.bucket}</h2>
          <p className="text-xs text-slate-400 mb-4">{period.upcoming} more booked ahead</p>
          {data.series.length === 0 ? (
            <p className="text-sm text-slate-400 py-16 text-center">No visits in this period.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.series} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="bucket" tickFormatter={tickFmt} tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip labelFormatter={(b) => tickFmt(String(b))} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="outpatient" name="Outpatient" stackId="v" fill="#6366f1" />
                  <Bar dataKey="emergency" name="Emergency" stackId="v" fill="#f43f5e" />
                  <Bar dataKey="inpatient" name="Admission" stackId="v" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <Network className="w-4 h-4 text-indigo-600" />
            <h2 className="font-semibold text-slate-900">Shared national record</h2>
          </div>
          <div className="text-3xl font-bold text-slate-900">{sharePct}%</div>
          <p className="text-sm text-slate-600 mt-1">
            of the {shared.seen} patients seen here arrived with records from other facilities
            ({shared.outside_records} diagnoses, results and prescriptions your staff did not have to repeat or re-ask for).
          </p>
          <Link href="/hospital/patients" className="mt-4 inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline">
            Open a patient record <ChevronRight className="w-3 h-3" />
          </Link>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card">
          <h2 className="font-semibold text-slate-900 mb-4">Departments</h2>
          {data.departments.length === 0 && <p className="text-sm text-slate-400">No active doctors.</p>}
          <div className="space-y-3">
            {data.departments.map(d => (
              <div key={d.specialization}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-slate-700">{d.specialization} <span className="text-xs text-slate-400">· {d.doctors} doctor{d.doctors !== 1 ? "s" : ""}</span></span>
                  <span className="font-medium text-slate-900">{d.visits}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100">
                  <div className="h-2 rounded-full bg-indigo-500" style={{ width: `${(d.visits / maxDept) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h2 className="font-semibold text-slate-900 mb-4">Top diagnoses made here</h2>
          {data.topDiagnoses.length === 0 ? <p className="text-sm text-slate-400">No diagnoses recorded in this period.</p> : (
            <table className="w-full text-sm">
              <tbody>
                {data.topDiagnoses.map(d => (
                  <tr key={d.icd_code} className="border-b border-slate-50 last:border-0">
                    <td className="py-2 pe-3 font-mono text-xs text-slate-500 w-20">{d.icd_code}</td>
                    <td className="py-2 pe-3 text-slate-700">{d.description}</td>
                    <td className="py-2 text-end font-medium text-slate-900">{d.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card" data-card="ratings">
          <h2 className="font-semibold text-slate-900 mb-3 flex items-center gap-2"><Star className="w-4 h-4 text-amber-500" /> Patient ratings</h2>
          {data.ratings.count === 0 ? <p className="text-sm text-slate-400">No ratings in this period.</p> : (<>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-slate-900">{data.ratings.average}</span>
              <span className="text-sm text-slate-500">out of 5 from {data.ratings.count} visit{data.ratings.count !== 1 ? "s" : ""}</span>
            </div>
            {data.ratings.comments.length > 0 && (
              <ul className="mt-3 space-y-2">
                {data.ratings.comments.map((c, i) => (
                  <li key={i} className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                    <span className="me-2 text-amber-500">{"★".repeat(c.stars)}<span className="text-slate-300">{"★".repeat(5 - c.stars)}</span></span>{c.comment}
                  </li>
                ))}
              </ul>
            )}
          </>)}
        </div>
        <div className="card">
          <h2 className="font-semibold text-slate-900 mb-3 flex items-center gap-2"><FileSignature className="w-4 h-4 text-indigo-600" /> Report applications</h2>
          <div className="text-3xl font-bold text-slate-900">{data.openReportRequests}</div>
          <p className="text-sm text-slate-600 mt-1">new applications for medical reports waiting for an appointment.</p>
          <Link href="/hospital/report-requests" className="mt-4 inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline">
            Open applications <ChevronRight className="w-3 h-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}
