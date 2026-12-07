import { redirect } from "next/navigation";
import { HeartPulse } from "lucide-react";
import { getSession } from "@/lib/auth";
import { getDiseases, type DiseaseRow } from "@/lib/portal";
import { EmptyState, FacilityTag, PageHeader, Pill, fmtDate } from "@/components/portal-ui";
import SectionLock from "@/components/SectionLock";
import { isSectionLocked, SECTION_LABELS } from "@/lib/section-lock";

export const dynamic = "force-dynamic";

const GROUPS: { key: string; title: string; hint: string; tone: "red" | "amber" | "slate" }[] = [
  { key: "chronic", title: "Chronic conditions", hint: "Long-term conditions followed by your doctors", tone: "red" },
  { key: "active", title: "Active", hint: "Currently being treated", tone: "amber" },
  { key: "resolved", title: "Past illnesses", hint: "Resolved — kept for your history", tone: "slate" },
];

export default async function DiseasesPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await isSectionLocked(session, "diseases")) return <SectionLock title={SECTION_LABELS.diseases} />;
  const rows = await getDiseases(session.user.id);

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={HeartPulse} title="My diseases" subtitle="Every diagnosis recorded for you, with the facility and doctor who made it" />
      {rows.length === 0 ? (
        <EmptyState icon={HeartPulse} title="No diagnoses" body="Diagnoses your doctors record will appear here." />
      ) : (
        <div className="space-y-8">
          {GROUPS.map((g) => {
            const list = rows.filter((r) => r.status === g.key);
            if (!list.length) return null;
            return (
              <section key={g.key}>
                <div className="mb-3 flex items-baseline gap-2">
                  <h2 className="font-semibold text-slate-900">{g.title}</h2>
                  <span className="text-sm text-slate-400">{list.length} · {g.hint}</span>
                </div>
                <div className="card divide-y divide-slate-100 p-0">
                  {list.map((d) => <Row key={d.id} d={d} tone={g.tone} />)}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Row({ d, tone }: { d: DiseaseRow; tone: "red" | "amber" | "slate" }) {
  return (
    <div className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-900">{d.description}</span>
          <Pill tone={tone}>{d.icd_code}</Pill>
          {d.severity && <span className="text-xs capitalize text-slate-400">{d.severity}</span>}
        </div>
        {d.notes && <p className="mt-1 text-sm text-slate-500">{d.notes}</p>}
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
          <FacilityTag name={d.facility_name} />
          {d.doctor_name && <span className="text-xs text-slate-500">Dr. {d.doctor_name}</span>}
        </div>
      </div>
      <div className="shrink-0 text-sm text-slate-500">{fmtDate(d.diagnosed_at)}</div>
    </div>
  );
}
