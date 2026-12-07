import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck, CheckCircle2, Clock, AlertCircle, HeartHandshake } from "lucide-react";
import { getSession } from "@/lib/auth";
import { getDiseases, getScreenings } from "@/lib/portal";
import { STATUS_LABEL, screeningStatus, type ScreeningStatus } from "@/lib/screening";
import { FacilityTag, PageHeader, fmtDate } from "@/components/portal-ui";
import SectionLock from "@/components/SectionLock";
import { isSectionLocked, SECTION_LABELS } from "@/lib/section-lock";

export const dynamic = "force-dynamic";

const STYLE: Record<ScreeningStatus, { cls: string; icon: typeof Clock }> = {
  up_to_date: { cls: "bg-green-100 text-green-800", icon: CheckCircle2 },
  due_soon: { cls: "bg-amber-100 text-amber-800", icon: Clock },
  due: { cls: "bg-amber-100 text-amber-800", icon: Clock },
  overdue: { cls: "bg-red-100 text-red-800", icon: AlertCircle },
  managed: { cls: "bg-blue-100 text-blue-800", icon: HeartHandshake },
};
const ORDER: ScreeningStatus[] = ["overdue", "due", "due_soon", "up_to_date", "managed"];

export default async function ScreeningPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await isSectionLocked(session, "screening")) return <SectionLock title={SECTION_LABELS.screening} />;
  const u = session.user;
  const [rows, dx] = await Promise.all([getScreenings(u.id), getDiseases(u.id)]);
  const programs = screeningStatus(u.dateOfBirth, u.gender, rows, dx).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={ShieldCheck} title="Screening" subtitle="National early-detection programmes you are eligible for, based on your age and sex" />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {programs.map(({ program, status, last, history, nextDue }) => {
          const S = STYLE[status];
          return (
            <section key={program.key} className={`card flex flex-col ${status === "overdue" ? "border-red-200" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-slate-900">{program.name}</h2>
                  <p className="text-sm text-slate-500">{program.test}</p>
                </div>
                <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${S.cls}`}>
                  <S.icon className="w-3.5 h-3.5" /> {STATUS_LABEL[status]}
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-xs text-slate-400">Who</dt><dd className="text-slate-700">{program.who}</dd></div>
                <div><dt className="text-xs text-slate-400">How often</dt><dd className="text-slate-700">{program.every}</dd></div>
                <div><dt className="text-xs text-slate-400">Last done</dt><dd className="text-slate-700">{last ? fmtDate(last.performed_at) : "Never"}</dd></div>
                <div><dt className="text-xs text-slate-400">Next due</dt>
                  <dd className={status === "overdue" ? "font-medium text-red-700" : "text-slate-700"}>
                    {status === "managed" ? "—" : nextDue ? fmtDate(nextDue) : last ? "Not repeated" : "Now"}
                  </dd></div>
              </dl>
              {status === "managed" && <p className="mt-3 text-sm text-slate-500">You already have this condition on your record, so it is followed by your doctors instead of screening.</p>}
              {last?.result_text && status !== "managed" && (
                <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  <span className="font-medium">Last result: </span>{last.result_text}
                </p>
              )}
              {history.length > 1 && (
                <ul className="mt-3 space-y-1 text-xs text-slate-500">
                  {history.slice(1).map((h) => <li key={h.id}>{fmtDate(h.performed_at)} · {h.result_text ?? h.result}</li>)}
                </ul>
              )}
              <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                <span className="min-w-0 text-xs text-slate-500">{last ? <FacilityTag name={last.facility_name} /> : program.where}</span>
                {(status === "overdue" || status === "due" || status === "due_soon") && (
                  <Link href="/dashboard/appointments" className="btn-primary shrink-0 px-3 py-1.5 text-xs">Book screening</Link>
                )}
              </div>
            </section>
          );
        })}
      </div>
      <p className="mt-6 text-xs text-slate-400">Screening finds disease early, before symptoms. Programme ages and intervals follow national public-health guidance; your doctor may advise a different schedule.</p>
    </div>
  );
}
