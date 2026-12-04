"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Search, User, AlertCircle, ChevronRight } from "lucide-react";
import { format } from "date-fns";

interface Patient {
  id: string; first_name: string; last_name: string; gender: string; age: number;
  last_appointment: string; appointment_count: number; active_diagnosis_count: number; allergy_count: number;
}

export default function DoctorPatientsPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      const params = search ? `?search=${encodeURIComponent(search)}` : "";
      fetch(`/api/doctor/patients${params}`).then(r => r.json())
        .then(d => { if (d.success) setPatients(d.data); })
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">My patients</h1>
        <p className="text-slate-500 text-sm mt-1">Patients you've seen or have upcoming visits with</p>
      </div>

      <div className="relative mb-5 max-w-sm">
        <Search className="absolute start-3 top-2.5 w-4 h-4 text-slate-400" />
        <input value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search patients…"
          className="w-full rounded-xl border border-slate-200 ps-9 pe-4 py-2.5 text-sm outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400" />
      </div>

      {loading ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : patients.length === 0 ? (
        <div className="card text-center text-slate-400 py-10 text-sm">No patients found.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {patients.map(p => (
            <Link key={p.id} href={`/doctor/patients/${p.id}`}
              className="card flex items-center gap-4 hover:shadow-md hover:border-blue-200 transition">
              <div className="w-11 h-11 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
                <span className="text-blue-700 font-bold text-sm">{p.first_name[0]}{p.last_name[0]}</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-slate-900">{p.first_name} {p.last_name}</div>
                <div className="text-xs text-slate-500">{p.age} yrs · {p.gender} · {p.appointment_count} visit{p.appointment_count !== 1 ? "s" : ""}</div>
                <div className="text-xs text-slate-400 mt-0.5">Last seen {format(new Date(p.last_appointment), "d MMM yyyy")}</div>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                {p.allergy_count > 0 && (
                  <span className="flex items-center gap-1 text-xs text-red-600 bg-red-50 rounded-full px-2 py-0.5">
                    <AlertCircle className="w-3 h-3" />{p.allergy_count} allergy{p.allergy_count !== 1 ? "ies" : ""}
                  </span>
                )}
                {p.active_diagnosis_count > 0 && (
                  <span className="text-xs text-slate-500">{p.active_diagnosis_count} active dx</span>
                )}
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
