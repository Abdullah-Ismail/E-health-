import { redirect } from "next/navigation";
import { FileBadge } from "lucide-react";
import { getSession } from "@/lib/auth";
import { getReports } from "@/lib/portal";
import { EmptyState, FacilityTag, PageHeader, Pill, fmtDate } from "@/components/portal-ui";
import SectionLock from "@/components/SectionLock";
import { isSectionLocked, SECTION_LABELS } from "@/lib/section-lock";

export const dynamic = "force-dynamic";

const TYPE: Record<string, { label: string; tone: "amber" | "green" | "blue" | "indigo" }> = {
  sick_leave: { label: "Sick leave", tone: "amber" },
  fitness: { label: "Fitness certificate", tone: "green" },
  driving_licence: { label: "Driving licence", tone: "blue" },
  disability: { label: "Disability report", tone: "indigo" },
  hajj: { label: "Hajj / Umrah", tone: "green" },
};

export default async function ReportsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await isSectionLocked(session, "reports")) return <SectionLock title={SECTION_LABELS.reports} />;
  const reports = await getReports(session.user.id);
  const leaveDays = reports.filter((r) => r.report_type === "sick_leave").reduce((n, r) => n + (r.days ?? 0), 0);

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={FileBadge} title="My reports"
        subtitle={`Sick leave, medical certificates and disability reports issued by your doctors${leaveDays ? ` · ${leaveDays} days of sick leave on record` : ""}`} />
      {reports.length === 0 ? (
        <EmptyState icon={FileBadge} title="No reports" body="Sick leave notes and medical certificates your doctors issue appear here, ready to show your employer." />
      ) : (
        <div className="card divide-y divide-slate-100 p-0">
          {reports.map((r) => {
            const t = TYPE[r.report_type] ?? TYPE.sick_leave;
            return (
              <div key={r.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{r.title}</span>
                    <Pill tone={t.tone}>{t.label}</Pill>
                  </div>
                  {r.details && <p className="mt-1 text-sm text-slate-600">{r.details}</p>}
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <FacilityTag name={r.facility_name} />
                    {r.doctor_name && <span>Dr. {r.doctor_name}</span>}
                    {r.report_number && <span>No. {r.report_number}</span>}
                  </div>
                </div>
                <div className="shrink-0 text-sm sm:text-end">
                  {r.start_date && (
                    <div className="font-medium text-slate-800">
                      {fmtDate(r.start_date, "d MMM")}{r.end_date && r.end_date !== r.start_date ? ` – ${fmtDate(r.end_date, "d MMM yyyy")}` : `, ${fmtDate(r.start_date, "yyyy")}`}
                    </div>
                  )}
                  <div className="text-xs text-slate-400">Issued {fmtDate(r.issued_at)}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
