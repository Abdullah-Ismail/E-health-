"use client";
import { format } from "date-fns";
import { BedDouble, Microscope, FileBadge, FileText } from "lucide-react";

const KIND = {
  discharge: { label: "Discharge summary", icon: BedDouble, cls: "bg-indigo-50 text-indigo-600" },
  pathology: { label: "Pathology", icon: Microscope, cls: "bg-rose-50 text-rose-600" },
  report: { label: "Medical report", icon: FileBadge, cls: "bg-amber-50 text-amber-600" },
} as const;

/** Discharge summaries, pathology and medical reports from every facility (doctor and hospital charts). */
export default function ChartDocuments({ documents }: { documents: { kind: keyof typeof KIND; id: string; at: string; title: string; body: string | null; facility_name: string | null; author: string | null }[] }) {
  return (
    <div className="card">
      <div className="flex items-center gap-2 mb-3"><FileText className="w-5 h-5 text-indigo-600" /><h2 className="font-semibold text-slate-900 text-sm">Clinical documents</h2><span className="text-xs text-slate-400">{documents.length}</span></div>
      {documents.length === 0 ? <p className="text-xs text-slate-400">No discharge summaries, pathology or medical reports.</p> : (
        <div className="divide-y divide-slate-100">
          {documents.map((d) => {
            const k = KIND[d.kind] ?? KIND.report;
            return (
              <details key={d.kind + d.id} className="group py-2">
                <summary className="flex cursor-pointer list-none items-start gap-3 [&::-webkit-details-marker]:hidden">
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${k.cls}`}><k.icon className="w-4 h-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-800">{d.title}</div>
                    <div className="text-[11px] text-slate-400">{k.label} · {format(new Date(d.at), "d MMM yyyy")}{d.facility_name ? ` · ${d.facility_name}` : ""}{d.author ? ` · ${d.author}` : ""}</div>
                  </div>
                </summary>
                {d.body && <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{d.body}</p>}
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
