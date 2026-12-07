// Patient control over who may open their record (modelled on e-Nabız's
// "privacy settings"), plus emergency (break-glass) access.
//
// The care-relationship rules in doctor.ts / facility.ts say who COULD open a
// record. This module applies the patient's own choice on top:
//
//   all_care  family doctor + doctors who treated them + care team at facilities
//             where they have a visit (default; the original rule)
//   treating  family doctor + doctors who examined them; hospital staff only
//             while the patient has a visit at that facility today
//   family    family doctor only
//   none      nobody, except emergency access
//
// A doctor the patient has blocked never gets in, whatever the level.
// Emergency access always works, but needs a reason, lasts EMERGENCY_HOURS,
// is written to the access log and the patient is notified straight away.
import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";

export const SHARING_LEVELS = ["all_care", "treating", "family", "none"] as const;
export type SharingLevel = (typeof SHARING_LEVELS)[number];

export const SHARING_LABELS: Record<SharingLevel, { title: string; body: string }> = {
  all_care: {
    title: "My care team",
    body: "My family doctor, every doctor who has treated me, and the staff of hospitals and clinics where I have a visit.",
  },
  treating: {
    title: "Only doctors who examined me",
    body: "My family doctor and doctors I have had a visit with. Hospital staff only on the day I am there.",
  },
  family: {
    title: "Only my family doctor",
    body: "Only the family doctor at my primary health care centre.",
  },
  none: {
    title: "Nobody",
    body: "No one can open my record. In an emergency a doctor can still open it, must give a reason, and I am told.",
  },
};

export const EMERGENCY_HOURS = 4;

/** The patient's choice. A deactivated or closed account counts as "none" (emergency access only). */
export async function getSharingLevel(patientId: string): Promise<SharingLevel> {
  const r = await query<{ record_sharing: SharingLevel; account_status: string }>("SELECT record_sharing, account_status FROM users WHERE id = $1", [patientId]);
  const row = r.rows[0];
  if (row && row.account_status !== "active") return "none";
  return row?.record_sharing ?? "all_care";
}

/** Does this user hold unexpired emergency access to the patient's record? */
export async function hasEmergencyAccess(userId: string, patientId: string): Promise<boolean> {
  const r = await query(
    "SELECT 1 FROM emergency_access WHERE user_id = $1 AND patient_id = $2 AND expires_at > NOW() LIMIT 1",
    [userId, patientId]
  );
  return r.rows.length > 0;
}

export interface AccessDecision {
  allowed: boolean;
  /** why: care | emergency | no_relationship | patient_choice | blocked */
  reason: "care" | "emergency" | "no_relationship" | "patient_choice" | "blocked";
}

/**
 * Doctor access with the patient's choice applied. `rel` is the doctor's care
 * relationship with the patient (computed by doctor.ts).
 */
export async function decideDoctorAccess(
  doctorUserId: string,
  patientId: string,
  rel: { isFamilyDoctor: boolean; hasOwnVisit: boolean; hasFacilityVisit: boolean; doctorId: string | null }
): Promise<AccessDecision> {
  if (await hasEmergencyAccess(doctorUserId, patientId)) return { allowed: true, reason: "emergency" };
  if (!rel.doctorId) return { allowed: false, reason: "no_relationship" };
  const [level, blocked] = await Promise.all([
    getSharingLevel(patientId),
    query("SELECT 1 FROM record_blocks WHERE patient_id = $1 AND doctor_id = $2", [patientId, rel.doctorId]),
  ]);
  if (blocked.rows.length) return { allowed: false, reason: "blocked" };
  const anyRel = rel.isFamilyDoctor || rel.hasOwnVisit || rel.hasFacilityVisit;
  if (!anyRel) return { allowed: false, reason: "no_relationship" };
  const ok =
    level === "all_care" ? anyRel :
    level === "treating" ? rel.isFamilyDoctor || rel.hasOwnVisit :
    level === "family" ? rel.isFamilyDoctor :
    false;
  return ok ? { allowed: true, reason: "care" } : { allowed: false, reason: "patient_choice" };
}

/**
 * Facility (hospital system account) access with the patient's choice applied.
 * `hasVisit` = any visit at the facility; `visitToday` = a visit within the
 * last/next 24 hours or a check-in today.
 */
export async function decideFacilityAccess(
  staffUserId: string,
  patientId: string,
  rel: { hasVisit: boolean; visitToday: boolean }
): Promise<AccessDecision> {
  if (await hasEmergencyAccess(staffUserId, patientId)) return { allowed: true, reason: "emergency" };
  if (!rel.hasVisit) return { allowed: false, reason: "no_relationship" };
  const level = await getSharingLevel(patientId);
  const ok = level === "all_care" ? true : level === "treating" ? rel.visitToday : false;
  return ok ? { allowed: true, reason: "care" } : { allowed: false, reason: "patient_choice" };
}

export const DENIED_MESSAGE: Record<AccessDecision["reason"], string> = {
  care: "",
  emergency: "",
  no_relationship: "You have no care relationship with this patient.",
  patient_choice: "This patient has limited who can open their record. In an emergency you can use emergency access: you must give a reason, and the patient is told.",
  blocked: "This patient has blocked you from their record. In an emergency you can use emergency access: you must give a reason, and the patient is told.",
};

/** Plain-language labels for the actions shown in the patient's access log */
export const ACCESS_ACTION_LABELS: Record<string, string> = {
  VIEW_PATIENT_CHART: "Opened your record",
  EMERGENCY_ACCESS: "Used emergency access to open your record",
  ADD_DIAGNOSIS: "Added a diagnosis",
  ADD_MEDICATION: "Added a medication",
  ISSUE_PRESCRIPTION: "Wrote a prescription",
  APPROVE_REFILL: "Approved a refill",
  REJECT_REFILL: "Declined a refill",
  RECORD_LAB_RESULTS: "Added test results",
  RECORD_IMAGING: "Added a radiology report",
  RECORD_PATHOLOGY: "Added a pathology report",
  WRITE_DISCHARGE_SUMMARY: "Wrote a discharge summary",
  ISSUE_MEDICAL_REPORT: "Issued a medical report",
  RECORD_VACCINATION: "Recorded a vaccination",
  CHECK_IN_PATIENT: "Checked you in",
  DESK_OPEN_IDENTITY: "Looked up your identity at the registration desk",
  LOOKUP_NATIONAL_ID: "Looked up your national ID",
  DISPENSE_PRESCRIPTION: "Dispensed a prescription",
  PHARMACY_VIEW_PRESCRIPTIONS: "Viewed your prescriptions at a pharmacy",
  FHIR_READ: "A hospital system read your record",
  FHIR_WRITE: "A hospital system added to your record",
  GUARDIAN_VIEW: "A parent or guardian opened your record",
  SHARE_VIEWED: "Opened a part of your record you shared",
  REACTIVATE_ACCOUNT: "Reopened your account at the registration desk",
};

/**
 * Open emergency access for a clinician. Only for a record they have a care
 * relationship with but the patient has restricted (check the patient in
 * first otherwise). Logged, and the patient is notified at once.
 */
export async function grantEmergencyAccess(input: {
  userId: string; patientId: string; facilityId: string | null; facilityName: string | null;
  actorName: string; reason: string; req?: Request;
}): Promise<{ expiresAt: string }> {
  const r = await query<{ id: string; expires_at: string }>(
    `INSERT INTO emergency_access (patient_id, user_id, facility_id, reason, expires_at)
     VALUES ($1, $2, $3, $4, NOW() + ($5 || ' hours')::interval) RETURNING id, expires_at`,
    [input.patientId, input.userId, input.facilityId, input.reason, String(EMERGENCY_HOURS)]
  );
  await logAudit(input.userId, "EMERGENCY_ACCESS", "patients", input.patientId, input.req, {
    patientId: input.patientId, facilityId: input.facilityId, reason: input.reason, emergencyAccessId: r.rows[0].id,
  });
  await createNotification(input.patientId, "record_access", "Emergency access to your record",
    `${input.actorName}${input.facilityName ? ` at ${input.facilityName}` : ""} opened your record using emergency access. ` +
    `Reason given: "${input.reason}". If you think this was wrong, report it from Who opened my record.`,
    { emergencyAccessId: r.rows[0].id });
  return { expiresAt: r.rows[0].expires_at };
}
