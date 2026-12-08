import Link from "next/link";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { ClipboardList, Building2, Stethoscope, ChevronDown, FileText, ScanLine, FlaskConical, Pill, HeartPulse } from "lucide-react";
import { getSession } from "@/lib/auth";
import { getVisits } from "@/lib/portal";
import { EmptyState, EncounterBadge, PageHeader, Pill as Tag } from "@/components/portal-ui";
import VisitRating from "@/components/VisitRating";
import OpenFromHash from "@/components/OpenFromHash";
import SectionLock from "@/components/SectionLock";
import { isSectionLocked, SECTION_LABELS } from "@/lib/section-lock";

export const dynamic = "force-dynamic";

const FILTERS = [
  { key: "", label: "All" },
  { key: "outpatient", label: "Outpatient" },
  { key: "emergency", label: "Emergency" },
  { key: "inpatient", label: "Admissions" },
];

export default async function VisitsPage({ searchParams }: { searchParams: { type?: string } }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await isSectionLocked(session, "visits")) return <SectionLock title={SECTION_LABELS.visits} />;
  const type = FILTERS.some((f) => f.key === searchParams.type) ? searchParams.type : "";
  const visits = await getVisits(session.user.id, { encounter: type || undefined });
  const facilities = new Set(visits.map((v) => v.facility_name).filter(Boolean)).size;

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <OpenFromHash />
      <PageHeader icon={ClipboardList} title="My visits"
        subtitle={`${visits.length} visit${visits.length === 1 ? "" : "s"} at ${facilities} facilit${facilities === 1 ? "y" : "ies"} — public and private, all in one record`} />

      <div className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link key={f.key} href={f.key ? `/dashboard/visits?type=${f.key}` : "/dashboard/visits"}
            className={`rounded-full border px-3.5 py-1.5 text-sm transition ${type === f.key ? "border-health-600 bg-health-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-health-200"}`}>
            {f.label}
          </Link>
        ))}
      </div>

      {visits.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No visits" body="Visits from clinics, primary health care centers and hospitals appear here after they are completed." />
      ) : (
        <div className="space-y-3">
          {visits.map((v) => (
            <details key={v.id} id={v.id} className="card group p-0 open:ring-1 open:ring-health-200">
              <summary className="flex cursor-pointer list-none items-start gap-4 p-5 [&::-webkit-details-marker]:hidden">
                <div className="w-14 shrink-0 rounded-xl bg-slate-50 py-2 text-center">
                  <div className="text-lg font-bold leading-none text-slate-900">{format(new Date(v.scheduled_at), "d")}</div>
                  <div className="mt-1 text-[11px] uppercase text-slate-500">{format(new Date(v.scheduled_at), "MMM yy")}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{v.department}</span>
                    <EncounterBadge type={v.encounter_type} />
                    {v.facility_ownership === "private" && <Tag>Private</Tag>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                    <span className="inline-flex items-center gap-1.5"><Building2 className="w-4 h-4 text-slate-400" />{v.facility_name ?? "—"}</span>
                    <span className="inline-flex items-center gap-1.5"><Stethoscope className="w-4 h-4 text-slate-400" />Dr. {v.doctor_name}</span>
                  </div>
                  <div className="mt-1.5 text-sm text-slate-500">{v.reason}</div>
                </div>
                <ChevronDown className="mt-1 w-5 h-5 shrink-0 text-slate-400 transition group-open:rotate-180" />
              </summary>

              <div className="grid gap-4 border-t border-slate-100 px-5 py-4 sm:grid-cols-2">
                {v.notes && <div className="sm:col-span-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><span className="font-medium">Doctor&apos;s note: </span>{v.notes}</div>}
                <Block icon={HeartPulse} title="Diagnoses" empty="No diagnosis recorded">
                  {v.diagnoses.map((d, i) => <li key={i}>{d.description} <span className="text-slate-400">({d.icd_code})</span></li>)}
                </Block>
                <Block icon={Pill} title="Medications" empty="No medication started">
                  {v.medications.map((m, i) => <li key={i}>{m.name} {m.dosage} <span className="text-slate-400">· {m.frequency}</span></li>)}
                </Block>
                <Block icon={FlaskConical} title="Tests" empty="No tests">
                  {v.labs.map((l, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span>{l.test_name}</span>
                      <span className={l.status === "normal" ? "text-slate-600" : "font-medium text-red-600"}>{l.value} {l.unit}</span>
                    </li>
                  ))}
                </Block>
                <Block icon={ScanLine} title="Imaging" empty="No imaging">
                  {v.imaging.map((im) => (
                    <li key={im.id}><Link href={`/dashboard/radiology#${im.id}`} className="text-health-700 hover:underline">{im.study_name}</Link>
                      {im.impression && <span className="block text-xs text-slate-500">{im.impression}</span>}</li>
                  ))}
                </Block>
                <div className="sm:col-span-2"><VisitRating visitId={v.id} initial={v.rating} recent={Date.now() - new Date(v.scheduled_at).getTime() < 30 * 864e5} /></div>
                {(v.epicrisis_id || v.report_count > 0) && (
                  <div className="sm:col-span-2 flex flex-wrap gap-2">
                    {v.epicrisis_id && <Link href={`/dashboard/epicrisis#${v.epicrisis_id}`} className="btn-secondary px-3 py-1.5 text-xs"><FileText className="w-3.5 h-3.5" /> Discharge summary</Link>}
                    {v.report_count > 0 && <Link href="/dashboard/reports" className="btn-secondary px-3 py-1.5 text-xs">Medical report{v.report_count > 1 ? "s" : ""}</Link>}
                  </div>
                )}
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}

function Block({ icon: Icon, title, empty, children }: { icon: typeof Pill; title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400"><Icon className="w-3.5 h-3.5" />{title}</div>
      {children.length ? <ul className="space-y-1 text-sm text-slate-700">{children}</ul> : <p className="text-sm text-slate-400">{empty}</p>}
    </div>
  );
}
