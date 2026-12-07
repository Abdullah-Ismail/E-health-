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

export default async function TestsPage({ searchParams }: { searchParams: { view?: string } }) {
  const byTest = searchParams.view === "by-test";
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

      {labs.length > 0 && (
        <div className="mb-5 flex gap-2" role="tablist">
          {([["", "By date"], ["by-test", "By test"]] as const).map(([v, l]) => (
            <Link key={v} href={v ? `?view=${v}` : "?"} role="tab" aria-selected={byTest === !!v}
              className={`rounded-full border px-3.5 py-1.5 text-sm ${byTest === !!v ? "border-health-600 bg-health-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-health-200"}`}>{l}</Link>
          ))}
        </div>
      )}

      {labs.length > 0 && byTest ? <ByTest labs={labs} /> : labs.length === 0 ? (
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

/** Every result of the same test together, newest first, with a small trend line (e-Nabız graph/table view). */
function ByTest({ labs }: { labs: LabRow[] }) {
  const tests = new Map<string, LabRow[]>();
  for (const l of labs) {
    const k = l.test_name.trim().toLowerCase();
    tests.set(k, [...(tests.get(k) ?? []), l]);
  }
  const list = Array.from(tests.values()).sort((a, b) => b.length - a.length || a[0].test_name.localeCompare(b[0].test_name));
  return (
    <div className="card divide-y divide-slate-100 p-0" data-view="by-test">
      {list.map((rows) => {
        const last = rows[0];
        return (
          <details key={last.test_name} className="group">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-5 py-3 hover:bg-slate-50">
              <span className="min-w-0 flex-1 font-medium text-slate-900">{last.test_name}<span className="ms-2 text-xs font-normal text-slate-400">{rows.length} result{rows.length > 1 ? "s" : ""}</span></span>
              <Sparkline rows={rows} />
              <span className="w-32 text-end font-semibold text-slate-900 whitespace-nowrap">{last.value} <span className="font-normal text-slate-400">{last.unit}</span></span>
              <span className="w-20 text-end">{last.status && <span className={STATUS[last.status] ?? "badge-normal"}>{last.status}</span>}</span>
            </summary>
            <table className="mb-2 w-full text-sm">
              <tbody>
                {rows.map((l) => (
                  <tr key={l.id} className="border-t border-slate-50">
                    <td className="px-5 py-2 text-slate-500 whitespace-nowrap">{format(new Date(l.tested_at), "d MMM yyyy")}</td>
                    <td className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">{l.value} <span className="font-normal text-slate-400">{l.unit}</span></td>
                    <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{l.reference_range ?? "—"}</td>
                    <td className="hidden px-3 py-2 sm:table-cell"><FacilityTag name={l.facility_name ?? l.lab_name} /></td>
                    <td className="px-5 py-2 text-end">{l.status && <span className={STATUS[l.status] ?? "badge-normal"}>{l.status}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        );
      })}
    </div>
  );
}

function Sparkline({ rows }: { rows: LabRow[] }) {
  const pts = rows.map((r) => ({ t: new Date(r.tested_at).getTime(), v: parseFloat(r.value) })).filter((p) => Number.isFinite(p.v)).reverse();
  if (pts.length < 2) return <span className="hidden w-24 sm:inline-block" />;
  const [t0, t1] = [pts[0].t, pts[pts.length - 1].t], vs = pts.map((p) => p.v);
  const [lo, hi] = [Math.min(...vs), Math.max(...vs)];
  const x = (t: number) => (t1 === t0 ? 48 : 2 + ((t - t0) / (t1 - t0)) * 92), y = (v: number) => (hi === lo ? 12 : 22 - ((v - lo) / (hi - lo)) * 20);
  return (
    <svg viewBox="0 0 96 24" className="hidden h-6 w-24 sm:block" aria-hidden="true">
      <polyline fill="none" stroke="#0d9488" strokeWidth="1.5" points={pts.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ")} />
      <circle cx={x(t1)} cy={y(pts[pts.length - 1].v)} r="2" fill="#0d9488" />
    </svg>
  );
}
