// National screening programmes and who they are for. Simplified from the
// Iraqi Ministry of Health early-detection programmes; intervals are typical
// public-health recommendations and can be tuned here in one place.
import type { ScreeningRow } from "@/lib/portal";

export type ProgramKey = "hypertension" | "diabetes" | "breast" | "cervical" | "colorectal" | "newborn";

export interface Program {
  key: ProgramKey;
  name: string;
  test: string;
  who: string;
  every: string;
  where: string;
  eligible: (age: number, gender: string) => boolean;
  /** ICD-10 prefixes: if the patient already has this condition, screening is replaced by follow-up care */
  managedBy?: string[];
}

export const PROGRAMS: Program[] = [
  { key: "hypertension", name: "High blood pressure", test: "Blood pressure measurement", who: "Adults 18 and over", every: "Every year",
    where: "Your primary health care center", eligible: (a) => a >= 18, managedBy: ["I10", "I11", "I12", "I13", "I15"] },
  { key: "diabetes", name: "Diabetes", test: "Fasting blood glucose", who: "Adults 40 and over", every: "Every 3 years",
    where: "Your primary health care center", eligible: (a) => a >= 40, managedBy: ["E10", "E11", "E13"] },
  { key: "breast", name: "Breast cancer", test: "Screening mammography", who: "Women aged 40–69", every: "Every 2 years",
    where: "Hospital radiology department (referral from your PHC)", eligible: (a, g) => g === "female" && a >= 40 && a <= 69 },
  { key: "cervical", name: "Cervical cancer", test: "Cervical cytology (Pap smear)", who: "Women aged 25–65", every: "Every 3 years",
    where: "Your primary health care center", eligible: (a, g) => g === "female" && a >= 25 && a <= 65 },
  { key: "colorectal", name: "Bowel cancer", test: "Faecal immunochemical test (FIT)", who: "Adults aged 50–75", every: "Every year",
    where: "Your primary health care center", eligible: (a) => a >= 50 && a <= 75 },
  { key: "newborn", name: "Newborn screening", test: "Heel-prick and hearing screen", who: "Babies in the first weeks of life", every: "Once",
    where: "Maternity hospital before discharge", eligible: (a) => a < 1 },
];

export type ScreeningStatus = "up_to_date" | "due_soon" | "due" | "overdue" | "managed";

export interface ProgramStatus {
  program: Program;
  status: ScreeningStatus;
  last: ScreeningRow | null;
  history: ScreeningRow[];
  nextDue: string | null;
}

export function ageFrom(dob: string | Date) {
  return Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 24 * 3600 * 1000));
}

/** Status of every programme this patient is eligible for. */
export function screeningStatus(
  dob: string | Date, gender: string, screenings: ScreeningRow[], diagnoses: { icd_code: string; status: string }[]
): ProgramStatus[] {
  const age = ageFrom(dob);
  const today = new Date();
  const soon = new Date(today.getTime() + 60 * 24 * 3600 * 1000);
  return PROGRAMS.filter((p) => p.eligible(age, gender)).map((program) => {
    const history = screenings.filter((s) => s.program === program.key);
    const last = history[0] ?? null;
    const managed = program.managedBy && diagnoses.some((d) => d.status !== "resolved" && program.managedBy!.some((c) => d.icd_code.startsWith(c)));
    let status: ScreeningStatus;
    if (managed) status = "managed";
    else if (!last) status = "due";
    else if (!last.next_due_date) status = "up_to_date";
    else if (new Date(last.next_due_date) < today) status = "overdue";
    else if (new Date(last.next_due_date) < soon) status = "due_soon";
    else status = "up_to_date";
    return { program, status, last, history, nextDue: last?.next_due_date ?? null };
  });
}

export const STATUS_LABEL: Record<ScreeningStatus, string> = {
  up_to_date: "Up to date", due_soon: "Due soon", due: "Due now", overdue: "Overdue", managed: "Under care",
};
