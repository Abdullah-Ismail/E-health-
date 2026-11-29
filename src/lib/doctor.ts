import { query } from "@/lib/db";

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
export async function doctorCanAccessPatient(doctorUserId: string, patientId: string): Promise<boolean> {
  // 3. Family physician: the patient is registered with this doctor at their PHC.
  const result = await query(
    `SELECT 1 FROM doctors d
     WHERE d.user_id = $1
       AND (
         EXISTS (SELECT 1 FROM users u WHERE u.id = $2 AND u.family_doctor_id = d.id)
         OR EXISTS (SELECT 1 FROM appointments a
                    WHERE a.patient_id = $2
                      AND (a.doctor_id = d.id OR (d.facility_id IS NOT NULL AND a.facility_id = d.facility_id)))
       )
     LIMIT 1`,
    [doctorUserId, patientId]
  );
  return result.rows.length > 0;
}
