import { query } from "@/lib/db";

/**
 * Who should review a refill request?
 *
 *  1. The doctor who prescribed the medication, if they are still an active doctor.
 *  2. Otherwise the patient's family physician at their primary health care
 *     center (users.family_doctor_id) — in the MoH model the PHC family doctor
 *     owns chronic-medication continuity.
 *
 * Returns the doctor's *user* id (refill_requests.doctor_id references users),
 * or null if nobody fits (then the request still shows up for the family doctor
 * once one is assigned, see the queue query in /api/doctor/refills).
 */
export async function routeRefillDoctor(prescribedBy: string | null, patientId: string): Promise<string | null> {
  const result = await query<{ user_id: string }>(
    `SELECT user_id FROM (
       SELECT d.user_id, 1 AS rank FROM doctors d
        WHERE d.is_active = TRUE AND d.user_id = $1
       UNION ALL
       SELECT d.user_id, 2 AS rank FROM users u JOIN doctors d ON d.id = u.family_doctor_id
        WHERE u.id = $2 AND d.is_active = TRUE
     ) c ORDER BY rank LIMIT 1`,
    [prescribedBy, patientId]
  );
  return result.rows[0]?.user_id ?? null;
}

/**
 * SQL condition (alias `r` = refill_requests, `pu` = patient users row) for
 * "this refill is in doctor $1's queue": routed to them, or unrouted and they
 * are the patient's family physician.
 */
export const REFILL_QUEUE_CONDITION = `(
  r.doctor_id = $1
  OR (r.doctor_id IS NULL AND EXISTS (
        SELECT 1 FROM doctors fd WHERE fd.id = pu.family_doctor_id AND fd.user_id = $1))
)`;
