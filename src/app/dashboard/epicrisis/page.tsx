import { redirect } from "next/navigation";
import { differenceInCalendarDays, format } from "date-fns";
import { FileText, ChevronDown, BedDouble } from "lucide-react";
import { getSession } from "@/lib/auth";
import { getEpicrises } from "@/lib/portal";
import { EmptyState, FacilityTag, Field, PageHeader, Pill } from "@/components/portal-ui";
import OpenFromHash from "@/components/OpenFromHash";
import SectionLock from "@/components/SectionLock";
import { isSectionLocked, SECTION_LABELS } from "@/lib/section-lock";

export const dynamic = "force-dynamic";

export default async function EpicrisisPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await isSectionLocked(session, "epicrisis")) return <SectionLock title={SECTION_LABELS.epicrisis} />;
  const rows = await getEpicrises(session.user.id);

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <OpenFromHash />
      <PageHeader icon={FileText} title="Discharge summaries" subtitle="Epicrisis written by the hospital at the end of each admission" />
      {rows.length === 0 ? (
        <EmptyState icon={BedDouble} title="No hospital admissions" body="When you are discharged from hospital, your discharge summary appears here and is shared with your family physician." />
      ) : (
        <div className="space-y-3">
          {rows.map((e, i) => {
            const nights = Math.max(0, differenceInCalendarDays(new Date(e.discharged_at), new Date(e.admitted_at)));
            return (
              <details key={e.id} id={e.id} open={i === 0} className="card group p-0 open:ring-1 open:ring-health-200">
                <summary className="flex cursor-pointer list-none items-start gap-4 p-5 [&::-webkit-details-marker]:hidden">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><BedDouble className="w-5 h-5" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{e.final_diagnosis}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                      <span>{format(new Date(e.admitted_at), "d MMM yyyy")} → {format(new Date(e.discharged_at), "d MMM yyyy")}</span>
                      <Pill tone="indigo">{nights === 0 ? "Same day" : `${nights} night${nights > 1 ? "s" : ""}`}</Pill>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <FacilityTag name={e.facility_name} />
                      {e.department && <span>{e.department}</span>}
                    </div>
                  </div>
                  <ChevronDown className="mt-1 w-5 h-5 shrink-0 text-slate-400 transition group-open:rotate-180" />
                </summary>
                <div className="grid gap-4 border-t border-slate-100 px-5 py-4 sm:grid-cols-2">
                  <Field label="Reason for admission">{e.admission_reason}</Field>
                  <Field label="Condition at discharge">{e.condition_at_discharge}</Field>
                  <div className="sm:col-span-2"><Field label="Hospital course">{e.hospital_course}</Field></div>
                  {e.procedures && <div className="sm:col-span-2"><Field label="Procedures">{e.procedures}</Field></div>}
                  <div className="sm:col-span-2"><Field label="Medications on discharge">{e.discharge_medications}</Field></div>
                  <div className="sm:col-span-2 rounded-xl bg-health-50/60 p-3"><Field label="Follow-up">{e.follow_up}</Field></div>
                  <Field label="Discharging doctor">{e.doctor_name ? `Dr. ${e.doctor_name}` : null}</Field>
                </div>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
