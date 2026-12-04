import { query } from "@/lib/db";
import { decideDoctorAccess, type AccessDecision } from "@/lib/consent";

export interface DoctorProfile {
  doctorId: string;
  specialization: string;
  hospital: string | null;
  facilityId: string | null;
  facilityName: string | null;
}

/** Resolve the `doctors` table row (and facility) for a logged-in doctor's user id. */
export async function getDoctorProfile(userId: string): Promise<DoctorProfile | null> {
  const result = await query<{ id: string; specialization: string; hospital: string | null; facility_id: string | null; facility_name: string | null }>(
    `SELECT d.id, d.specialization, d.hospital, d.facility_id, f.name AS facility_name
     FROM doctors d LEFT JOIN facilities f ON f.id = d.facility_id
     WHERE d.user_id = $1 AND d.is_active = TRUE`,
    [userId]
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    doctorId: row.id,
    specialization: row.specialization,
    hospital: row.facility_name || row.hospital,
    facilityId: row.facility_id,
    facilityName: row.facility_name,
  };
}

/**
 * Who may open a patient's chart (the shared national record)?
 *
 *  1. Treating doctor: shares at least one appointment with the patient
 *     (past or upcoming) — the original rule, also used by messaging.
 *  2. Facility care team: the patient has a visit (past or upcoming) at the
 *     facility this doctor works at. An ER doctor at the general hospital can
 *     open a patient registered at that hospital even if the patient was
 *     booked under a colleague. A front-desk check-in by national ID
 *     (POST /api/doctor/check-in) creates exactly such a visit, so checking a
 *     patient in is what opens their chart to that facility. Looking an ID up
 *     without checking in reveals identity only, never the clinical record.
 *  3. Family physician: the patient is registered with this doctor
 *     (users.family_doctor_id) at their primary health care center.
 *
 * Once a doctor may open the chart, they see the patient's WHOLE record from
 * every facility — that is the point of a shared national record. Access is
 * still tied to a real care relationship, and every chart view is audited.
 */
export async function doctorCareRelationship(doctorUserId: string, patientId: string) {
  const r = await query<{ id: string; is_family: boolean; own_visit: boolean; facility_visit: boolean }>(
    `SELECT d.id,
            EXISTS (SELECT 1 FROM users u WHERE u.id = $2 AND u.family_doctor_id = d.id) AS is_family,
            EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id = $2 AND a.doctor_id = d.id) AS own_visit,
            (d.facility_id IS NOT NULL AND EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id = $2 AND a.facility_id = d.facility_id)) AS facility_visit
     FROM doctors d WHERE d.user_id = $1 LIMIT 1`,
    [doctorUserId, patientId]
  );
  const row = r.rows[0];
  return {
    doctorId: row?.id ?? null,
    isFamilyDoctor: !!row?.is_family,
    hasOwnVisit: !!row?.own_visit,
    hasFacilityVisit: !!row?.facility_visit,
  };
}

/** Access decision with the reason (for the UI); applies the patient's privacy choice. */
export async function doctorAccessDecision(doctorUserId: string, patientId: string): Promise<AccessDecision> {
  return decideDoctorAccess(doctorUserId, patientId, await doctorCareRelationship(doctorUserId, patientId));
}

/**
 * The care relationship (rules 1-3 above), then the patient's own choice
 * (users.record_sharing and blocked doctors, see lib/consent.ts). Emergency
 * access granted to this doctor in the last few hours also lets them in.
 */
export async function doctorCanAccessPatient(doctorUserId: string, patientId: string): Promise<boolean> {
  return (await doctorAccessDecision(doctorUserId, patientId)).allowed;
}
