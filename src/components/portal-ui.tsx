// Small presentational pieces shared by the patient portal pages (server-safe, no hooks).
import { Building2, type LucideIcon } from "lucide-react";
import { format } from "date-fns";

export function PageHeader({ icon: Icon, title, subtitle, children }: { icon: LucideIcon; title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-health-50 text-health-600"><Icon className="w-5 h-5" /></span>
        <div>
          <h1 className="text-xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <div className="card flex flex-col items-center py-14 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400"><Icon className="w-6 h-6" /></span>
      <div className="mt-3 font-medium text-slate-800">{title}</div>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{body}</p>
    </div>
  );
}

export function FacilityTag({ name }: { name: string | null }) {
  if (!name) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
      <Building2 className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{name}</span>
    </span>
  );
}

const ENCOUNTER: Record<string, { label: string; cls: string }> = {
  outpatient: { label: "Outpatient", cls: "bg-slate-100 text-slate-700" },
  emergency: { label: "Emergency", cls: "bg-red-100 text-red-700" },
  inpatient: { label: "Admission", cls: "bg-indigo-100 text-indigo-700" },
};
export function EncounterBadge({ type }: { type: string }) {
  const e = ENCOUNTER[type] ?? ENCOUNTER.outpatient;
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${e.cls}`}>{e.label}</span>;
}

export function Pill({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "green" | "amber" | "red" | "blue" | "indigo" }) {
  const t = {
    slate: "bg-slate-100 text-slate-700", green: "bg-green-100 text-green-800", amber: "bg-amber-100 text-amber-800",
    red: "bg-red-100 text-red-800", blue: "bg-blue-100 text-blue-800", indigo: "bg-indigo-100 text-indigo-700",
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${t}`}>{children}</span>;
}

export const fmtDate = (d: string | Date | null | undefined, f = "d MMM yyyy") => (d ? format(new Date(d), f) : "—");

/** A labelled block of free text inside a report */
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  if (children == null || children === "") return null;
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-0.5 whitespace-pre-line text-sm text-slate-700">{children}</div>
    </div>
  );
}
