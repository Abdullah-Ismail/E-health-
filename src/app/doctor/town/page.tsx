"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Building2, Users, Network, Activity, ArrowRight, Hospital, BedDouble, Siren } from "lucide-react";
import { FACILITY_COLORS, FACILITY_TYPE_LABEL, type TownFacility } from "@/components/town-shared";

const TownMap = dynamic(() => import("@/components/TownMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full flex items-center justify-center text-sm text-slate-400">Loading map…</div>,
});

interface Overview {
  facilities: (TownFacility & { lab_results: number; city: string; governorate: string })[];
  totals: { residents: number; visits: number; cross_facility_patients: number; diagnoses: number; active_medications: number };
  flows: { from_name: string; from_type: string; to_name: string; to_type: string; transfers: number; patients: number }[];
  districts: { district: string; residents: number }[];
}

export default function TownOverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/town/overview").then(r => r.json())
      .then(d => { if (d.success) setData(d.data); else setError(d.error || "Failed to load"); })
      .catch(() => setError("Failed to load"));
  }, []);

  if (error) return <div className="p-8 text-sm text-red-500">{error}</div>;
  if (!data) return <div className="p-8 text-sm text-slate-400">Loading town health network…</div>;

  const { totals } = data;
  const city = data.facilities[0]?.city;
  const gov = data.facilities[0]?.governorate;
  const sharePct = totals.residents ? Math.round((totals.cross_facility_patients / totals.residents) * 100) : 0;
  const maxFlow = Math.max(1, ...data.flows.map(f => f.transfers));

  return (
    <div className="p-8 max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Town health network</h1>
        <p className="text-sm text-slate-500">
          {city ? `${city}, ${gov} governorate · ` : ""}{data.facilities.length} facilities sharing one national patient record
        </p>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { icon: Users, label: "Residents on the record", value: totals.residents },
          { icon: Activity, label: "Completed visits", value: totals.visits },
          { icon: Network, label: "Patients seen at 2+ facilities", value: totals.cross_facility_patients, sub: `${sharePct}% of residents` },
          { icon: Building2, label: "Diagnoses with source facility", value: totals.diagnoses },
        ].map(k => (
          <div key={k.label} className="card">
            <div className="flex items-center gap-2 text-xs text-slate-500"><k.icon className="w-4 h-4 text-blue-600" />{k.label}</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{k.value.toLocaleString()}</div>
            {k.sub && <div className="text-xs text-slate-400">{k.sub}</div>}
          </div>
        ))}
      </div>

      {/* Map + legend */}
      <div className="card p-0 overflow-hidden">
        <div className="h-[420px] relative z-0">
          <TownMap facilities={data.facilities} selected={selected} onSelect={setSelected} />
        </div>
        <div className="flex flex-wrap gap-4 px-5 py-3 border-t border-slate-100 text-xs text-slate-600">
          {Object.entries(FACILITY_TYPE_LABEL).map(([type, label]) => (
            <span key={type} className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: FACILITY_COLORS[type] }} />{label}
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Facilities */}
        <div className="card lg:col-span-3">
          <h2 className="font-semibold text-slate-900 mb-3">Facilities</h2>
          <div className="divide-y divide-slate-100">
            {data.facilities.map(f => (
              <button key={f.id} onClick={() => setSelected(f.id)}
                className={`w-full text-start py-3 px-2 -mx-2 rounded-lg transition ${selected === f.id ? "bg-blue-50" : "hover:bg-slate-50"}`}>
                <div className="flex items-start gap-3">
                  <span className="mt-1 w-2.5 h-2.5 rounded-full shrink-0" style={{ background: FACILITY_COLORS[f.type] }} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-900">{f.name}</div>
                    <div className="text-xs text-slate-400">
                      {FACILITY_TYPE_LABEL[f.type]} · {f.ownership} · {f.district}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-xs text-slate-600">
                      {f.type !== "lab" && <span>{f.doctor_count} doctor{f.doctor_count === 1 ? "" : "s"}</span>}
                      {f.type !== "lab" && <span>{f.patients} patients</span>}
                      {f.type !== "lab" && <span>{f.visits_12m} visits / 12 mo</span>}
                      {f.type === "lab" && <span>{f.lab_results} lab results</span>}
                      {f.beds ? <span className="flex items-center gap-1"><BedDouble className="w-3 h-3" />{f.beds} beds</span> : null}
                      {f.er_visits > 0 && <span className="flex items-center gap-1 text-red-600"><Siren className="w-3 h-3" />{f.er_visits} ER</span>}
                      {f.admissions > 0 && <span className="flex items-center gap-1 text-amber-700"><Hospital className="w-3 h-3" />{f.admissions} admissions</span>}
                      {f.upcoming > 0 && <span className="text-slate-400">{f.upcoming} upcoming</span>}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          {/* Patient journeys */}
          <div className="card">
            <h2 className="font-semibold text-slate-900">Patient journeys between facilities</h2>
            <p className="text-xs text-slate-500 mb-3">Consecutive visits by the same patient at two different facilities. Each one is a moment the receiving doctor relied on the shared record.</p>
            <div className="space-y-3">
              {data.flows.map((f, i) => (
                <div key={i}>
                  <div className="flex items-center gap-1.5 text-xs text-slate-700">
                    <span className="truncate" style={{ color: FACILITY_COLORS[f.from_type] }}>{f.from_name}</span>
                    <ArrowRight className="w-3 h-3 shrink-0 text-slate-400" />
                    <span className="truncate" style={{ color: FACILITY_COLORS[f.to_type] }}>{f.to_name}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <div className="h-1.5 rounded-full bg-blue-500" style={{ width: `${(f.transfers / maxFlow) * 100}%` }} />
                    <span className="text-[11px] text-slate-400 shrink-0">{f.transfers} · {f.patients} pts</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Districts */}
          <div className="card">
            <h2 className="font-semibold text-slate-900 mb-3">Residents by district</h2>
            <div className="space-y-1.5">
              {data.districts.map(d => (
                <div key={d.district} className="flex justify-between text-sm">
                  <span className="text-slate-600">{d.district}</span>
                  <span className="font-medium text-slate-900">{d.residents}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
