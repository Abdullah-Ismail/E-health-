// Follow-up plan for chronic diseases (e-Nabız "Kronik hastalık takip"): for each long-term
// condition in the record, the checks a patient is usually due for and when each was last done,
// worked out from labs, vital signs and visits already in the record. The intervals are common
// guideline defaults (ADA, ESC/ESH, KDIGO, GINA) kept simple on purpose; the treating doctor's
// plan always wins, and the page says so.
import { query } from "@/lib/db";

export interface Check {
  key: string;
  label: string;
  everyMonths: number;
  /** where we look for the last time it was done */
  source: { lab?: RegExp; vital?: "bp" | "weight" | "glucose"; visit?: boolean };
  why: string;
}

export interface Condition { key: string; label: string; icd: RegExp; checks: Check[] }

const visit = (months: number, why: string): Check => ({ key: "visit", label: "Doctor's review", everyMonths: months, source: { visit: true }, why });
const bp: Check = { key: "bp", label: "Blood pressure", everyMonths: 3, source: { vital: "bp" }, why: "Keeps the heart, kidneys and eyes safe" };
const lipids: Check = { key: "lipids", label: "Cholesterol (LDL)", everyMonths: 12, source: { lab: /ldl|lipid|cholesterol/i }, why: "Checks the risk to the heart and blood vessels" };
const kidney: Check = { key: "kidney", label: "Kidney function (creatinine / eGFR)", everyMonths: 12, source: { lab: /creatinine|egfr/i }, why: "Some conditions and medicines affect the kidneys" };

export const CONDITIONS: Condition[] = [
  {
    key: "diabetes", label: "Diabetes", icd: /^E1[0-4]/i,
    checks: [
      { key: "hba1c", label: "HbA1c", everyMonths: 6, source: { lab: /hba1c|a1c/i }, why: "Shows your average blood sugar over 3 months" },
      bp, lipids, kidney,
      { key: "weight", label: "Weight", everyMonths: 6, source: { vital: "weight" }, why: "Weight changes affect blood sugar" },
      visit(6, "Review medicines, feet and eyes with your doctor"),
    ],
  },
  { key: "hypertension", label: "High blood pressure", icd: /^I1[0-5]/i, checks: [bp, kidney, lipids, visit(6, "Review your medicines and readings")] },
  { key: "lipids", label: "High cholesterol", icd: /^E78/i, checks: [lipids, visit(12, "Review your treatment and heart risk")] },
  {
    key: "ckd", label: "Chronic kidney disease", icd: /^N18/i,
    checks: [{ ...kidney, everyMonths: 6 }, bp, visit(6, "Review kidney results and medicines")],
  },
  { key: "asthma", label: "Asthma", icd: /^J45/i, checks: [visit(12, "Check your inhaler technique and asthma action plan")] },
];

export type CheckStatus = "ok" | "due-soon" | "overdue" | "never";
export interface PlanItem extends Omit<Check, "source"> { last: string | null; lastValue: string | null; due: string | null; status: CheckStatus }
export interface PlanCondition { key: string; label: string; diagnoses: { icd_code: string; description: string; diagnosed_at: string }[]; items: PlanItem[] }

const addMonths = (d: Date, m: number) => { const x = new Date(d); x.setMonth(x.getMonth() + m); return x; };

export function statusFor(last: Date | null, everyMonths: number, now = new Date()): { due: Date | null; status: CheckStatus } {
  if (!last) return { due: null, status: "never" };
  const due = addMonths(last, everyMonths);
  if (due < now) return { due, status: "overdue" };
  if (due < addMonths(now, 1)) return { due, status: "due-soon" };
  return { due, status: "ok" };
}

export async function getFollowUpPlan(patientId: string): Promise<PlanCondition[]> {
  const [dx, labs, vitals, visits] = await Promise.all([
    query<{ icd_code: string; description: string; diagnosed_at: string }>(
      `SELECT icd_code, description, diagnosed_at FROM diagnoses WHERE patient_id = $1 AND status IN ('chronic','active') ORDER BY diagnosed_at`, [patientId]),
    query<{ test_name: string; value: string; unit: string | null; tested_at: string }>(
      `SELECT test_name, value, unit, tested_at FROM lab_results WHERE patient_id = $1 ORDER BY tested_at DESC`, [patientId]),
    query<{ recorded_at: string; sys: number | null; dia: number | null; weight: string | null; glucose: string | null }>(
      `SELECT recorded_at, blood_pressure_systolic AS sys, blood_pressure_diastolic AS dia, weight, blood_glucose AS glucose
         FROM vital_signs WHERE patient_id = $1 ORDER BY recorded_at DESC`, [patientId]),
    query<{ scheduled_at: string }>(
      `SELECT scheduled_at FROM appointments WHERE patient_id = $1 AND status = 'completed' ORDER BY scheduled_at DESC LIMIT 1`, [patientId]),
  ]);

  const plan: PlanCondition[] = [];
  for (const c of CONDITIONS) {
    const matched = dx.rows.filter((d) => c.icd.test(d.icd_code));
    if (!matched.length) continue;
    const items = c.checks.map(({ source, ...check }): PlanItem => {
      let last: string | null = null, lastValue: string | null = null;
      if (source.lab) {
        const l = labs.rows.find((r) => source.lab!.test(r.test_name));
        if (l) { last = l.tested_at; lastValue = `${l.value}${l.unit ? " " + l.unit : ""}`; }
      } else if (source.vital === "bp") {
        const v = vitals.rows.find((r) => r.sys && r.dia);
        if (v) { last = v.recorded_at; lastValue = `${v.sys}/${v.dia} mmHg`; }
      } else if (source.vital === "weight") {
        const v = vitals.rows.find((r) => r.weight);
        if (v) { last = v.recorded_at; lastValue = `${Number(v.weight)} kg`; }
      } else if (source.visit) {
        last = visits.rows[0]?.scheduled_at ?? null;
      }
      const s = statusFor(last ? new Date(last) : null, check.everyMonths);
      return { ...check, last, lastValue, due: s.due?.toISOString() ?? null, status: s.status };
    });
    plan.push({ key: c.key, label: c.label, diagnoses: matched, items });
  }
  return plan;
}
