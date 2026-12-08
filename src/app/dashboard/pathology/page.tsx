import { redirect } from "next/navigation";
import { format } from "date-fns";
import { Microscope, ChevronDown } from "lucide-react";
import { getSession } from "@/lib/auth";
import { getPathology } from "@/lib/portal";
import { EmptyState, FacilityTag, Field, PageHeader, Pill, fmtDate } from "@/components/portal-ui";
import OpenFromHash from "@/components/OpenFromHash";
import SectionLock from "@/components/SectionLock";
import { isSectionLocked, SECTION_LABELS } from "@/lib/section-lock";

export const dynamic = "force-dynamic";

export default async function PathologyPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await isSectionLocked(session, "pathology")) return <SectionLock title={SECTION_LABELS.pathology} />;
  const reports = await getPathology(session.user.id);

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <OpenFromHash />
      <PageHeader icon={Microscope} title="Pathology" subtitle="Biopsy, surgical specimen and cytology reports" />
      {reports.length === 0 ? (
        <EmptyState icon={Microscope} title="No pathology reports" body="When a tissue sample or smear is examined, the pathologist's report appears here." />
      ) : (
        <div className="space-y-3">
          {reports.map((r) => (
            <details key={r.id} id={r.id} className="card group p-0 open:ring-1 open:ring-health-200">
              <summary className="flex cursor-pointer list-none items-start gap-4 p-5 [&::-webkit-details-marker]:hidden">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-50 text-slate-500"><Microscope className="w-5 h-5" /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{r.specimen}</span>
                    {r.procedure && <Pill>{r.procedure}</Pill>}
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-700">{r.diagnosis}</p>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>Collected {format(new Date(r.collected_at), "d MMM yyyy")}</span>
                    <FacilityTag name={r.facility_name} />
                  </div>
                </div>
                <ChevronDown className="mt-1 w-5 h-5 shrink-0 text-slate-400 transition group-open:rotate-180" />
              </summary>
              <div className="grid gap-4 border-t border-slate-100 px-5 py-4 sm:grid-cols-2">
                <div className="sm:col-span-2"><Field label="Macroscopic (gross)">{r.gross}</Field></div>
                <div className="sm:col-span-2"><Field label="Microscopic">{r.microscopic}</Field></div>
                <div className="sm:col-span-2"><Field label="Diagnosis">{r.diagnosis}</Field></div>
                <Field label="Pathologist">{r.pathologist}</Field>
                <Field label="Requested by">{r.ordered_by ? `Dr. ${r.ordered_by}` : null}</Field>
                <Field label="Reported">{fmtDate(r.reported_at)}</Field>
                <Field label="Accession number">{r.accession_number}</Field>
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
