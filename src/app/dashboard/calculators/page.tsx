import { redirect } from "next/navigation";
import { Calculator } from "lucide-react";
import { getSession } from "@/lib/auth";
import { query } from "@/lib/db";
import { PageHeader, fmtDate } from "@/components/portal-ui";
import Calculators from "@/components/Calculators";

export const dynamic = "force-dynamic";

/** BMI and heart-risk calculators, filled in from the latest vital signs (e-Nabız calculators). */
export default async function CalculatorsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const id = session.user.id;
  const [u, v, dx] = await Promise.all([
    query<{ age: number; gender: string }>("SELECT EXTRACT(YEAR FROM age(date_of_birth))::int AS age, gender FROM users WHERE id = $1", [id]),
    query<{ weight: string | null; height: string | null; sys: number | null; at: string }>(
      `SELECT (SELECT weight FROM vital_signs WHERE patient_id = $1 AND weight IS NOT NULL ORDER BY recorded_at DESC LIMIT 1) AS weight,
              (SELECT height FROM vital_signs WHERE patient_id = $1 AND height IS NOT NULL ORDER BY recorded_at DESC LIMIT 1) AS height,
              (SELECT blood_pressure_systolic FROM vital_signs WHERE patient_id = $1 AND blood_pressure_systolic IS NOT NULL ORDER BY recorded_at DESC LIMIT 1) AS sys,
              (SELECT MAX(recorded_at) FROM vital_signs WHERE patient_id = $1) AS at`, [id]),
    query<{ icd_code: string }>("SELECT icd_code FROM diagnoses WHERE patient_id = $1 AND status IN ('chronic','active')", [id]),
  ]);
  const vv = v.rows[0];
  const codes = dx.rows.map((d) => d.icd_code);
  const prefill = {
    age: u.rows[0]?.age ?? 40, sex: (u.rows[0]?.gender === "female" ? "female" : "male") as "male" | "female",
    weight: vv?.weight ? String(Number(vv.weight)) : "", height: vv?.height ? String(Number(vv.height)) : "", sbp: vv?.sys ? String(vv.sys) : "",
    diabetes: codes.some((c) => /^E1[0-4]/i.test(c)), treatedBp: codes.some((c) => /^I1[0-5]/i.test(c)),
    from: vv?.at ? `measurements up to ${fmtDate(vv.at)}` : null,
  };
  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={Calculator} title="Health calculators" subtitle="Body mass index and an estimate of your heart and stroke risk" />
      <Calculators p={prefill} />
    </div>
  );
}
