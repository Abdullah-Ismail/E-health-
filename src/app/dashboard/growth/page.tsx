import { redirect } from "next/navigation";
import Link from "next/link";
import { Baby } from "lucide-react";
import { getSession } from "@/lib/auth";
import { getGrowth, band, MAX_MONTHS } from "@/lib/growth";
import { listSelf, SELF_KINDS } from "@/lib/self-records";
import { PageHeader, Pill, fmtDate } from "@/components/portal-ui";
import GrowthChart from "@/components/GrowthChart";
import GrowthForm from "@/components/GrowthForm";

export const dynamic = "force-dynamic";

const ord = (p: number) => { const n = Math.round(p); return n < 1 ? "below the 1st" : n > 99 ? "above the 99th" : `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`; };

/** Child growth percentiles (e-Nabız "Büyüme gelişme"): WHO standards, 0-5 years. */
export default async function GrowthPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const g = await getGrowth(session.user.id);
  if (!g) redirect("/login");

  if (g.ageMonths > MAX_MONTHS + 12) {
    return (
      <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8">
        <PageHeader icon={Baby} title="Growth chart" subtitle="Weight and height percentiles for children under 5, from the WHO growth standards" />
        <div className="card text-sm text-slate-600">
          Growth charts here cover children up to 5 years old. To see your child&apos;s chart, switch to them from{" "}
          <Link href="/dashboard/family" className="text-health-700 underline">Family</Link>.
        </div>
      </div>
    );
  }

  const latest = (k: "weight" | "height") => [...g.points].reverse().find((p) => (k === "weight" ? p.weightZ : p.heightZ) != null);
  const lw = latest("weight"), lh = latest("height");
  const home = (await listSelf(SELF_KINDS.measurements, session.user.id)) as Parameters<typeof GrowthForm>[0]["homeRows"];
  const years = Math.floor(g.ageMonths / 12), months = Math.floor(g.ageMonths % 12);

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={Baby} title={`${g.name}'s growth`} subtitle={`${years ? `${years} y ` : ""}${months} m · compared with the WHO growth standards for ${g.gender === "female" ? "girls" : "boys"}`} />
      {g.ageMonths > MAX_MONTHS && <p className="mb-4 text-sm text-amber-700">{g.name} is over 5 years old, so new measurements fall outside these charts.</p>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        {[["Weight", lw, lw?.weight, lw?.weightZ, lw?.weightP, "kg"], ["Length / height", lh, lh?.height, lh?.heightZ, lh?.heightP, "cm"]].map(([label, p, v, z, pc, unit]) => (
          <div key={label as string} className="card" data-measure={label as string}>
            <div className="text-sm text-slate-500">{label as string}</div>
            {p ? (
              <>
                <div className="mt-1 text-2xl font-bold text-slate-900">{v as number} {unit as string}</div>
                <div className="mt-1 text-sm text-slate-600" data-percentile={Math.round(pc as number)}>{ord(pc as number)} percentile · {fmtDate((p as { date: string }).date)}</div>
                <div className="mt-2"><Pill tone={band(z as number).tone}>{band(z as number).label}</Pill></div>
              </>
            ) : <div className="mt-1 text-sm text-slate-500">No measurement yet</div>}
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card"><h2 className="mb-2 font-semibold text-slate-900">Weight for age</h2><GrowthChart measure="weight" gender={g.gender} points={g.points} /></section>
        <section className="card"><h2 className="mb-2 font-semibold text-slate-900">Length / height for age</h2><GrowthChart measure="height" gender={g.gender} points={g.points} /></section>
      </div>
      <p className="mt-2 text-xs text-slate-500">Filled dots were measured at a clinic, open dots at home. Lines show the 3rd, 15th, 50th, 85th and 97th percentiles.</p>

      <div className="mt-6"><GrowthForm homeRows={home} /></div>

      <p className="mt-6 text-xs text-slate-500">
        Source: WHO Child Growth Standards (2006). Most healthy children stay between the 3rd and 97th percentile and follow their own line.
        A single reading is not a diagnosis; talk to your child&apos;s doctor about any worry.
      </p>
    </div>
  );
}
