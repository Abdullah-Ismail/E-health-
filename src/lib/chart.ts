import { query } from "@/lib/db";

/**
 * The patient's whole shared national record, every row tagged with the
 * facility it was recorded at. Used by the doctor chart and the hospital
 * chart; callers must check access (doctorCanAccessPatient /
 * facilityCanAccessPatient) and audit the view first.
 * Returns null when the patient does not exist.
 */
export async function getPatientChart(patientId: string) {
  const [patient, diagnoses, medications, allergies, labResults, vaccinations, vitals, visits, imaging] = await Promise.all([
    query(
      `SELECT id, first_name, last_name, gender, date_of_birth, blood_type, phone, email, national_id, district,
              EXTRACT(YEAR FROM AGE(date_of_birth))::int AS age
       FROM users WHERE id = $1 AND role = 'patient'`,
      [patientId]
    ),
    query(
      `SELECT x.*, f.name AS facility_name, f.type AS facility_type,
              u.first_name AS doctor_first_name, u.last_name AS doctor_last_name
       FROM diagnoses x
       LEFT JOIN facilities f ON f.id = x.facility_id
       LEFT JOIN users u ON u.id = x.doctor_id
       WHERE x.patient_id = $1 ORDER BY x.diagnosed_at DESC`,
      [patientId]
    ),
    query(
      `SELECT x.*, f.name AS facility_name, f.type AS facility_type,
              u.first_name AS doctor_first_name, u.last_name AS doctor_last_name
       FROM medications x
       LEFT JOIN facilities f ON f.id = x.facility_id
       LEFT JOIN users u ON u.id = x.prescribed_by
       WHERE x.patient_id = $1 ORDER BY (x.status = 'active') DESC, x.start_date DESC`,
      [patientId]
    ),
    query(`SELECT * FROM allergies WHERE patient_id = $1`, [patientId]),
    query(
      `SELECT x.*, f.name AS facility_name, f.type AS facility_type
       FROM lab_results x LEFT JOIN facilities f ON f.id = x.facility_id
       WHERE x.patient_id = $1 ORDER BY x.tested_at DESC LIMIT 30`,
      [patientId]
    ),
    query(
      `SELECT x.*, f.name AS facility_name, f.type AS facility_type
       FROM vaccinations x LEFT JOIN facilities f ON f.id = x.facility_id
       WHERE x.patient_id = $1 ORDER BY x.administered_at DESC`,
      [patientId]
    ),
    query(
      `SELECT x.*, f.name AS facility_name
       FROM vital_signs x LEFT JOIN facilities f ON f.id = x.facility_id
       WHERE x.patient_id = $1 ORDER BY x.recorded_at DESC LIMIT 5`,
      [patientId]
    ),
    // Visit history across every facility, with what was recorded at each visit
    query(
      `SELECT a.id, a.scheduled_at, a.status, a.reason, a.notes, a.encounter_type, a.type, a.checked_in_at,
              f.id AS facility_id, f.name AS facility_name, f.type AS facility_type, f.ownership AS facility_ownership,
              d.specialization, u.first_name AS doctor_first_name, u.last_name AS doctor_last_name,
              COALESCE((SELECT json_agg(json_build_object('icd_code', dx.icd_code, 'description', dx.description))
                        FROM diagnoses dx WHERE dx.appointment_id = a.id), '[]') AS diagnoses,
              COALESCE((SELECT json_agg(m.name || ' ' || m.dosage) FROM medications m WHERE m.appointment_id = a.id), '[]') AS medications,
              (SELECT COUNT(*)::int FROM lab_results l WHERE l.appointment_id = a.id) AS lab_count
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       JOIN users u ON u.id = d.user_id
       LEFT JOIN facilities f ON f.id = COALESCE(a.facility_id, d.facility_id)
       WHERE a.patient_id = $1 AND a.status != 'cancelled'
       ORDER BY a.scheduled_at DESC
       LIMIT 60`,
      [patientId]
    ),
    query(
      `SELECT x.*, f.name AS facility_name, f.type AS facility_type
       FROM imaging_studies x LEFT JOIN facilities f ON f.id = x.facility_id
       WHERE x.patient_id = $1 ORDER BY x.performed_at DESC LIMIT 30`,
      [patientId]
    ),
  ]);

  if (!patient.rows[0]) return null;
  return {
    patient: patient.rows[0],
    diagnoses: diagnoses.rows,
    medications: medications.rows,
    allergies: allergies.rows,
    labResults: labResults.rows,
    vaccinations: vaccinations.rows,
    vitals: vitals.rows,
    visits: visits.rows,
    imaging: imaging.rows,
  };
}
