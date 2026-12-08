import { redirect } from "next/navigation";
import { format } from "date-fns";
import { ScanLine, ChevronDown, Info } from "lucide-react";
import { getSession } from "@/lib/auth";
import { getImaging } from "@/lib/portal";
import { EmptyState, FacilityTag, Field, PageHeader, Pill } from "@/components/portal-ui";
import OpenFromHash from "@/components/OpenFromHash";
import SectionLock from "@/components/SectionLock";
import { isSectionLocked, SECTION_LABELS } from "@/lib/section-lock";

export const dynamic = "force-dynamic";

const MODALITY_TONE: Record<string, "blue" | "indigo" | "amber" | "green" | "red" | "slate"> = {
  "X-ray": "slate", Ultrasound: "blue", CT: "indigo", MRI: "indigo", Mammography: "red", Echo: "green",
};

export default async function RadiologyPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await isSectionLocked(session, "radiology")) return <SectionLock title={SECTION_LABELS.radiology} />;
  const studies = await getImaging(session.user.id);

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <OpenFromHash />
      <PageHeader icon={ScanLine} title="Radiology" subtitle="X-ray, ultrasound, CT, MRI, mammography and echo reports from every facility" />
      <div className="mb-5 flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
        <Info className="mt-0.5 w-4 h-4 shrink-0 text-slate-400" />
        Written radiologist reports are shown here. Doctors at any facility can open the same report, so a scan does not need repeating when you change clinic.
      </div>
      {studies.length === 0 ? (
        <EmptyState icon={ScanLine} title="No imaging" body="Imaging reports will appear here after a scan is reported." />
      ) : (
        <div className="space-y-3">
          {studies.map((s) => (
            <details key={s.id} id={s.id} className="card group p-0 open:ring-1 open:ring-health-200">
              <summary className="flex cursor-pointer list-none items-start gap-4 p-5 [&::-webkit-details-marker]:hidden">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-50 text-slate-500"><ScanLine className="w-5 h-5" /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{s.study_name}</span>
                    <Pill tone={MODALITY_TONE[s.modality] ?? "slate"}>{s.modality}</Pill>
                  </div>
                  {s.impression && <p className="mt-1 text-sm text-slate-600">{s.impression}</p>}
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>{format(new Date(s.performed_at), "d MMM yyyy")}</span>
                    <FacilityTag name={s.facility_name} />
                  </div>
                </div>
                <ChevronDown className="mt-1 w-5 h-5 shrink-0 text-slate-400 transition group-open:rotate-180" />
              </summary>
              <div className="grid gap-4 border-t border-slate-100 px-5 py-4 sm:grid-cols-2">
                <div className="sm:col-span-2"><Field label="Findings">{s.findings}</Field></div>
                <div className="sm:col-span-2"><Field label="Impression">{s.impression}</Field></div>
                <Field label="Reported by">{s.radiologist}</Field>
                <Field label="Requested by">{s.ordered_by ? `Dr. ${s.ordered_by}` : null}</Field>
                <Field label="Accession number">{s.accession_number}</Field>
                <Field label="Report status">{s.status === "final" ? "Final" : "Preliminary"}</Field>
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
