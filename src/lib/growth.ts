// Child growth percentiles against the WHO Child Growth Standards (0-5 years), using the LMS
// method WHO publishes: z = ((x / M)^L - 1) / (L * S). Measurements come from clinic vital signs
// and from what a parent records at home. Above 5 years WHO uses different references, so the
// page says growth charts here cover children under 5.
import { query } from "@/lib/db";
import { WEIGHT_BOYS, WEIGHT_GIRLS, HEIGHT_BOYS, HEIGHT_GIRLS, type LMS } from "@/lib/growth-data";

export type Measure = "weight" | "height";
export const MAX_MONTHS = 60;
export const CURVES = [3, 15, 50, 85, 97] as const;
const CURVE_Z: Record<number, number> = { 3: -1.880794, 15: -1.036433, 50: 0, 85: 1.036433, 97: 1.880794 };

export function table(measure: Measure, gender: string): LMS[] {
  const girl = gender === "female";
  return measure === "weight" ? (girl ? WEIGHT_GIRLS : WEIGHT_BOYS) : girl ? HEIGHT_GIRLS : HEIGHT_BOYS;
}

/** age in months (fractional) on a date */
export function ageMonths(dob: string | Date, on: string | Date) {
  return (new Date(on).getTime() - new Date(dob).getTime()) / (86400000 * 30.4375);
}

/** L, M, S at a fractional month, interpolated between the monthly rows */
export function lmsAt(t: LMS[], months: number): LMS | null {
  if (months < 0 || months > MAX_MONTHS) return null;
  const i = Math.floor(months), f = months - i;
  if (i >= MAX_MONTHS) return t[MAX_MONTHS];
  const [a, b] = [t[i], t[i + 1]];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export function zScore([L, M, S]: LMS, x: number) {
  return L === 0 ? Math.log(x / M) / S : (Math.pow(x / M, L) - 1) / (L * S);
}
export function valueAt([L, M, S]: LMS, z: number) {
  return L === 0 ? M * Math.exp(S * z) : M * Math.pow(1 + L * S * z, 1 / L);
}

/** standard normal CDF (Abramowitz-Stegun 7.1.26), accurate to ~1e-7 */
export function percentile(z: number) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return 100 * 0.5 * (1 + Math.sign(z) * erf);
}

export function band(z: number): { label: string; tone: "green" | "amber" | "red" } {
  if (z < -3) return { label: "Far below the usual range", tone: "red" };
  if (z < -2) return { label: "Below the usual range", tone: "amber" };
  if (z > 3) return { label: "Far above the usual range", tone: "red" };
  if (z > 2) return { label: "Above the usual range", tone: "amber" };
  return { label: "Within the usual range", tone: "green" };
}

/** curves for a chart: for each percentile, [month, value] every month */
export function curves(measure: Measure, gender: string) {
  const t = table(measure, gender);
  return CURVES.map((p) => ({ p, points: t.map((lms, m) => [m, valueAt(lms, CURVE_Z[p])] as [number, number]) }));
}

export interface GrowthPoint { date: string; source: "clinic" | "home"; months: number; weight: number | null; height: number | null;
  weightZ: number | null; weightP: number | null; heightZ: number | null; heightP: number | null }

export async function getGrowth(patientId: string) {
  const u = await query<{ date_of_birth: string; gender: string; first_name: string }>(
    "SELECT date_of_birth, gender, first_name FROM users WHERE id = $1", [patientId]);
  const child = u.rows[0];
  if (!child) return null;
  const r = await query<{ date: string; source: "clinic" | "home"; weight: number | null; height: number | null }>(
    `SELECT recorded_at::date::text AS date, 'clinic' AS source, weight::float AS weight, height::float AS height
       FROM vital_signs WHERE patient_id = $1 AND (weight IS NOT NULL OR height IS NOT NULL)
     UNION ALL
     SELECT measured_on::text, 'home', weight_kg::float, height_cm::float FROM growth_measurements WHERE patient_id = $1
     ORDER BY 1`, [patientId]);
  const wt = table("weight", child.gender), ht = table("height", child.gender);
  const points: GrowthPoint[] = r.rows.map((x) => {
    const months = ageMonths(child.date_of_birth, x.date);
    const wl = x.weight ? lmsAt(wt, months) : null, hl = x.height ? lmsAt(ht, months) : null;
    const weightZ = wl && x.weight ? zScore(wl, x.weight) : null, heightZ = hl && x.height ? zScore(hl, x.height) : null;
    return { ...x, months, weightZ, heightZ, weightP: weightZ == null ? null : percentile(weightZ), heightP: heightZ == null ? null : percentile(heightZ) };
  });
  return { name: child.first_name, gender: child.gender, dob: child.date_of_birth, ageMonths: ageMonths(child.date_of_birth, new Date()), points };
}
