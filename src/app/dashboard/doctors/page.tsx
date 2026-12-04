"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, Star, MapPin, Video, GraduationCap, Languages, Briefcase, X } from "lucide-react";
import { format } from "date-fns";

interface DoctorRow {
  id: string; first_name: string; last_name: string; specialization: string; hospital: string | null;
  rating: string; bio: string | null; fee: string; telemedicine: boolean; in_person: boolean;
  languages: string[] | null; education: string | null; experience_years: number | null;
  next_available_slot: string | null; review_count: number;
}
interface ReviewRow { id: string; rating: number; comment: string | null; created_at: string; patient_first_name: string; }
interface DoctorDetail extends DoctorRow {
  reviews: ReviewRow[];
  availability: { day_of_week: number; start_time: string; end_time: string }[];
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function DoctorsPage() {
  const [search, setSearch] = useState("");
  const [specializations, setSpecializations] = useState<string[]>([]);
  const [selectedSpec, setSelectedSpec] = useState("All");
  const [typeFilter, setTypeFilter] = useState("all");
  const [doctors, setDoctors] = useState<DoctorRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<DoctorDetail | null>(null);

  useEffect(() => {
    fetch("/api/doctors/specializations").then(r => r.json()).then(d => {
      if (d.success) setSpecializations(["All", ...d.data]);
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (selectedSpec !== "All") params.set("specialization", selectedSpec);
    if (search.trim()) params.set("name", search.trim());
    if (typeFilter !== "all") params.set("type", typeFilter);
    const res = await fetch(`/api/doctors?${params}`);
    const data = await res.json();
    if (data.success) setDoctors(data.data.items);
    setLoading(false);
  }, [selectedSpec, search, typeFilter]);

  useEffect(() => {
    const t = setTimeout(load, 300); // debounce the name search
    return () => clearTimeout(t);
  }, [load]);

  async function openDetail(id: string) {
    const res = await fetch(`/api/doctors/${id}`);
    const data = await res.json();
    if (data.success) setDetail(data.data);
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="px-8 py-6 border-b border-slate-200 bg-white">
          <h1 className="text-2xl font-bold text-slate-900 mb-4">Find a doctor</h1>
          <div className="relative mb-4">
            <Search className="absolute start-3 top-3 w-4 h-4 text-slate-400" />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search by doctor name…"
              className="w-full rounded-xl border border-slate-200 ps-10 pe-4 py-2.5 text-sm outline-none focus:border-health-400 focus:ring-1 focus:ring-health-400" />
          </div>
          <div className="flex gap-2 mb-4">
            {[["all", "All types"], ["telemedicine", "Video only"], ["in-person", "In-person only"]].map(([v, l]) => (
              <button key={v} onClick={() => setTypeFilter(v)}
                className={`rounded-full px-4 py-1.5 text-xs font-medium border transition ${typeFilter === v ? "bg-health-600 text-white border-health-600" : "bg-white text-slate-600 border-slate-200 hover:border-health-300"}`}>
                {l}
              </button>
            ))}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {specializations.map(s => (
              <button key={s} onClick={() => setSelectedSpec(s)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium border transition ${selectedSpec === s ? "bg-health-600 text-white border-health-600" : "bg-white text-slate-600 border-slate-200 hover:border-health-300"}`}>
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-8 space-y-3">
          {loading && <p className="text-sm text-slate-500">Searching doctors…</p>}
          {!loading && doctors.length === 0 && <p className="text-sm text-slate-500">No doctors match your filters.</p>}
          {!loading && doctors.map(d => (
            <button key={d.id} onClick={() => openDetail(d.id)}
              className="w-full card flex items-center gap-5 text-start hover:border-health-300 transition">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-health-100 text-health-800 font-semibold shrink-0">
                {d.first_name[0]}{d.last_name[0]}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-slate-900">Dr. {d.first_name} {d.last_name}</div>
                <div className="text-sm text-slate-500">{d.specialization} · {d.hospital || "Private practice"}</div>
                <div className="flex items-center gap-3 mt-1 text-xs text-slate-400 flex-wrap">
                  <span className="flex items-center gap-1"><Star className="w-3 h-3 text-amber-400 fill-amber-400" />{parseFloat(d.rating).toFixed(1)} ({d.review_count} reviews)</span>
                  {d.telemedicine && <span className="flex items-center gap-1"><Video className="w-3 h-3" />Video</span>}
                  {d.in_person && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />In person</span>}
                  <span>{parseFloat(d.fee).toFixed(0)} JOD</span>
                </div>
              </div>
              <div className="text-end text-xs text-slate-500 shrink-0">
                {d.next_available_slot
                  ? <><div className="text-slate-400">Next available</div><div className="font-medium text-health-700">{format(new Date(d.next_available_slot), "EEE d MMM HH:mm")}</div></>
                  : <div className="text-slate-400">No slots this week</div>}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Detail panel */}
      {detail && (
        <div className="w-[380px] shrink-0 border-s border-slate-200 bg-white overflow-y-auto">
          <div className="p-6">
            <div className="flex items-start justify-between mb-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-health-100 text-health-800 font-semibold text-lg">
                {detail.first_name[0]}{detail.last_name[0]}
              </div>
              <button onClick={() => setDetail(null)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <h2 className="text-lg font-bold text-slate-900">Dr. {detail.first_name} {detail.last_name}</h2>
            <p className="text-sm text-slate-500">{detail.specialization} · {detail.hospital || "Private practice"}</p>
            <div className="flex items-center gap-2 mt-2 text-sm">
              <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
              <span className="font-medium">{parseFloat(detail.rating).toFixed(1)}</span>
              <span className="text-slate-400 text-xs">({detail.reviews.length} recent reviews)</span>
            </div>

            <Link href="/dashboard/appointments" className="btn-primary w-full justify-center mt-4">Book appointment</Link>

            {detail.bio && <p className="mt-5 text-sm text-slate-600">{detail.bio}</p>}

            <div className="mt-5 space-y-2 text-sm text-slate-600">
              {detail.experience_years != null && (
                <div className="flex items-center gap-2"><Briefcase className="w-4 h-4 text-slate-400" />{detail.experience_years} years of experience</div>
              )}
              {detail.education && (
                <div className="flex items-center gap-2"><GraduationCap className="w-4 h-4 text-slate-400" />{detail.education}</div>
              )}
              {detail.languages && detail.languages.length > 0 && (
                <div className="flex items-center gap-2"><Languages className="w-4 h-4 text-slate-400" />{detail.languages.join(", ")}</div>
              )}
            </div>

            <h3 className="mt-6 mb-2 font-semibold text-slate-900 text-sm">Weekly schedule</h3>
            <div className="space-y-1 text-xs text-slate-600">
              {detail.availability.length === 0 && <p className="text-slate-400">No availability configured.</p>}
              {detail.availability.map((a, i) => (
                <div key={i} className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5">
                  <span>{DAY_NAMES[a.day_of_week]}</span>
                  <span>{a.start_time.slice(0, 5)} – {a.end_time.slice(0, 5)}</span>
                </div>
              ))}
            </div>

            <h3 className="mt-6 mb-2 font-semibold text-slate-900 text-sm">Patient reviews</h3>
            <div className="space-y-3">
              {detail.reviews.length === 0 && <p className="text-xs text-slate-400">No reviews yet.</p>}
              {detail.reviews.map(r => (
                <div key={r.id} className="rounded-xl bg-slate-50 p-3">
                  <div className="flex items-center gap-1 mb-1">
                    {[1, 2, 3, 4, 5].map(n => (
                      <Star key={n} className={`w-3 h-3 ${n <= r.rating ? "text-amber-400 fill-amber-400" : "text-slate-200"}`} />
                    ))}
                    <span className="ms-auto text-[10px] text-slate-400">{format(new Date(r.created_at), "d MMM yyyy")}</span>
                  </div>
                  {r.comment && <p className="text-xs text-slate-600">{r.comment}</p>}
                  <p className="text-[10px] text-slate-400 mt-1">— {r.patient_first_name}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
