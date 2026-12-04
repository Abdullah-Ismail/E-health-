"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { Search, AlertCircle, ChevronRight, Network, ContactRound, Siren } from "lucide-react";

interface Patient {
  id: string; first_name: string; last_name: string; gender: string; national_id: string; mrn: string | null; district: string | null; age: number;
  last_visit: string | null; next_visit: string | null; visits_here: number; had_emergency: boolean; other_facilities: number; allergy_count: number;
}

const groupId = (id: string) => id.replace(/(\d{4})(?=\d)/g, "$1 ");

export default function HospitalPatientsPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      fetch(`/api/hospital/patients${search ? `?search=${encodeURIComponent(search)}` : ""}`).then(r => r.json())
        .then(d => { if (d.success) setPatients(d.data); })
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  return (
    <div className="p-8">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Patients &amp; results</h1>
          <p className="text-slate-500 text-sm mt-1">
            Patients with a visit at your facility. Open one to see their national record and add lab or imaging results.
          </p>
        </div>
        <Link href="/hospital/check-in" className="btn-secondary text-sm"><ContactRound className="w-4 h-4" /> New patient? Registration desk</Link>
      </div>

      <div className="relative mb-5 max-w-sm">
        <Search className="absolute start-3 top-2.5 w-4 h-4 text-slate-400" />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Name, national ID or file number…"
          className="w-full rounded-xl border border-slate-200 ps-9 pe-4 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-400" />
      </div>

      {loading ? <p className="text-sm text-slate-400">Loading…</p> : patients.length === 0 ? (
        <div className="card text-center text-slate-400 py-10 text-sm">No patients found.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {patients.map(p => (
            <Link key={p.id} href={`/hospital/patients/${p.id}`}
              className="card p-4 flex items-center gap-4 hover:shadow-md hover:border-indigo-200 transition">
              <div className="w-11 h-11 rounded-full bg-indigo-100 flex items-center justify-center shrink-0">
                <span className="text-indigo-700 font-bold text-sm">{p.first_name[0]}{p.last_name[0]}</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-slate-900 truncate">{p.first_name} {p.last_name}</div>
                <div className="text-xs text-slate-500 capitalize">{p.age} yrs · {p.gender}{p.district ? ` · ${p.district}` : ""}</div>
                <div className="text-[11px] text-slate-400 font-mono">{groupId(p.national_id)}{p.mrn ? <span className="text-indigo-600"> · {p.mrn}</span> : ""}</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {p.visits_here} visit{p.visits_here !== 1 ? "s" : ""} here
                  {p.last_visit ? ` · last ${format(new Date(p.last_visit), "d MMM yyyy")}` : ""}
                  {p.next_visit ? ` · next ${format(new Date(p.next_visit), "d MMM")}` : ""}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                {p.other_facilities > 0 && (
                  <span className="flex items-center gap-1 text-[11px] text-indigo-700 bg-indigo-50 rounded-full px-2 py-0.5" title="Also has visits at other facilities">
                    <Network className="w-3 h-3" />+{p.other_facilities}
                  </span>
                )}
                {p.allergy_count > 0 && (
                  <span className="flex items-center gap-1 text-[11px] text-red-600 bg-red-50 rounded-full px-2 py-0.5"><AlertCircle className="w-3 h-3" />allergy</span>
                )}
                {p.had_emergency && <Siren className="w-3.5 h-3.5 text-rose-400" aria-label="Has had an emergency visit here" />}
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
