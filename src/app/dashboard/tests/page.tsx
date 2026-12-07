import Link from "next/link";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { FlaskConical, LineChart } from "lucide-react";
import { getSession } from "@/lib/auth";
import { getLabs, type LabRow } from "@/lib/portal";
import { EmptyState, FacilityTag, PageHeader } from "@/components/portal-ui";
import SectionLock from "@/components/SectionLock";
import { isSectionLocked, SECTION_LABELS } from "@/lib/section-lock";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { normal: "badge-normal", high: "badge-high", low: "badge-low", critical: "badge-critical" };

export default async function TestsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await isSectionLocked(session, "tests")) return <SectionLock title={SECTION_LABELS.tests} />;
  const labs = await getLabs(session.user.id);

  // Group by day + facility: one "order" per visit
  const groups = new Map<string, { date: string; facility: string | null; rows: LabRow[] }>();
  for (const l of labs) {
    const key = `${format(new Date(l.tested_at), "yyyy-MM-dd")}|${l.facility_name ?? l.lab_name ?? ""}`;
    if (!groups.has(key)) groups.set(key, { date: l.tested_at, facility: l.facility_name ?? l.lab_name, rows: [] });
    groups.get(key)!.rows.push(l);
  }
  const outOfRange = labs.filter((l) => l.status && l.status !== "normal").length;

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={FlaskConical} title="My tests"
        subtitle={`${labs.length} results from ${groups.size} test orders${outOfRange ? ` · ${outOfRange} outside the reference range` : ""}`}>
        <Link href="/dashboard/records" className="btn-secondary text-xs"><LineChart className="w-4 h-4" /> Trends & explanations</Link>
      </PageHeader>

      {labs.length === 0 ? (
        <EmptyState icon={FlaskConical} title="No test results" body="Blood tests and other laboratory results will appear here once the lab reports them." />
      ) : (
        <div className="space-y-4">
          {Array.from(groups.values()).map((g) => (
            <section key={g.date + g.facility} className="card p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
                <div className="font-semibold text-slate-900">{format(new Date(g.date), "d MMMM yyyy")}</div>
                <FacilityTag name={g.facility} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-start text-xs text-slate-400">
                      <th className="px-5 py-2 font-medium">Test</th>
                      <th className="px-3 py-2 font-medium">Result</th>
                      <th className="px-3 py-2 font-medium">Reference</th>
                      <th className="px-5 py-2 font-medium text-end">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.rows.map((l) => (
                      <tr key={l.id} className={`border-t border-slate-50 ${l.status === "critical" ? "bg-red-50/60" : l.status && l.status !== "normal" ? "bg-amber-50/40" : ""}`}>
                        <td className="px-5 py-2.5 text-slate-800">{l.test_name}{l.loinc_code && <span className="ms-2 font-mono text-[10px] text-slate-400" title="LOINC code: the international code for this test">LOINC {l.loinc_code}</span>}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900 whitespace-nowrap">{l.value} <span className="font-normal text-slate-400">{l.unit}</span></td>
                        <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">{l.reference_range ?? "—"}</td>
                        <td className="px-5 py-2.5 text-end">{l.status && <span className={STATUS[l.status] ?? "badge-normal"}>{l.status}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
