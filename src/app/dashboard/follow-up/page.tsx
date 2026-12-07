import { redirect } from "next/navigation";
import Link from "next/link";
import { CalendarCheck, CheckCircle2, AlertTriangle, Clock, HelpCircle } from "lucide-react";
import { getSession } from "@/lib/auth";
import { getFollowUpPlan, type CheckStatus } from "@/lib/follow-up";
import { EmptyState, PageHeader, Pill, fmtDate } from "@/components/portal-ui";
import SectionLock from "@/components/SectionLock";
import { closedSections, SECTION_LABELS } from "@/lib/section-lock";

export const dynamic = "force-dynamic";

const STATUS: Record<CheckStatus, { label: string; tone: "green" | "amber" | "red" | "slate"; icon: typeof Clock }> = {
  ok: { label: "Up to date", tone: "green", icon: CheckCircle2 },
  "due-soon": { label: "Due this month", tone: "amber", icon: Clock },
  overdue: { label: "Overdue", tone: "red", icon: AlertTriangle },
  never: { label: "No record yet", tone: "slate", icon: HelpCircle },
};

/** Follow-up plan for long-term conditions, built from the record (e-Nabız chronic disease follow-up). */
export default async function FollowUpPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const closed = await closedSections(session);
  if (closed.has("diseases")) return <SectionLock title={SECTION_LABELS.diseases} />;
  if (closed.has("tests")) return <SectionLock title={SECTION_LABELS.tests} />;
  const plan = await getFollowUpPlan(session.user.id);
  const counts = plan.flatMap((c) => c.items).reduce((a, i) => ({ ...a, [i.status]: (a[i.status] ?? 0) + 1 }), {} as Record<string, number>);

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={CalendarCheck} title="Follow-up plan" subtitle="Regular checks for your long-term conditions, and when each was last done" />
      {plan.length === 0 ? (
        <EmptyState icon={CalendarCheck} title="No long-term conditions" body="If a doctor records diabetes, high blood pressure, high cholesterol, kidney disease or asthma, a follow-up plan will appear here." />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap gap-2 text-sm">
            {(["overdue", "due-soon", "never", "ok"] as CheckStatus[]).filter((s) => counts[s]).map((s) => (
              <Pill key={s} tone={STATUS[s].tone}>{counts[s]} {STATUS[s].label.toLowerCase()}</Pill>
            ))}
          </div>
          <div className="space-y-6">
            {plan.map((c) => (
              <section key={c.key} className="card p-0" data-condition={c.key}>
                <div className="border-b border-slate-100 p-4">
                  <h2 className="font-semibold text-slate-900">{c.label}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {c.diagnoses.map((d) => `${d.description} (${d.icd_code}), since ${fmtDate(d.diagnosed_at, "MMM yyyy")}`).join(" · ")}
                  </p>
                </div>
                <ul className="divide-y divide-slate-100">
                  {c.items.map((i) => {
                    const s = STATUS[i.status];
                    return (
                      <li key={i.key} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center" data-status={i.status}>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-slate-900">{i.label}</span>
                            <span className="text-xs text-slate-400">every {i.everyMonths} months</span>
                          </div>
                          <p className="mt-0.5 text-sm text-slate-500">{i.why}</p>
                        </div>
                        <div className="shrink-0 text-sm sm:w-60 sm:text-end">
                          <div className="text-slate-700">{i.last ? <>Last: {fmtDate(i.last)}{i.lastValue && <span className="text-slate-500"> · {i.lastValue}</span>}</> : "Not done yet"}</div>
                          {i.due && <div className="text-xs text-slate-500">Next by {fmtDate(i.due)}</div>}
                        </div>
                        <div className="shrink-0 sm:w-36 sm:text-end"><Pill tone={s.tone}><s.icon className="me-1 h-3.5 w-3.5" />{s.label}</Pill></div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          <p className="mt-6 text-xs text-slate-500">
            These are common guideline intervals, worked out from the results and visits in your record. Your doctor may plan a different schedule for you; follow their advice.{" "}
            <Link href="/dashboard/appointments" className="text-health-700 underline">Book a check</Link>
          </p>
        </>
      )}
    </div>
  );
}
