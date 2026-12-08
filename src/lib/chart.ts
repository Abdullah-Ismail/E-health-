import { query } from "@/lib/db";

/**
 * The patient's whole shared national record, every row tagged with the
 * facility it was recorded at. Used by the doctor chart and the hospital
 * chart; callers must check access (doctorCanAccessPatient /
 * facilityCanAccessPatient) and audit the view first.
 * Returns null when the patient does not exist.
 */
export async function getPatientChart(patientId: string) {
  const [patient, diagnoses, medications, allergies, labResults, vaccinations, vitals, visits, imaging, documents] = await Promise.all([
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
      `SELECT a.id, a.scheduled_at, a.status, a.reason, a.notes, a.patient_note, a.encounter_type, a.type, a.checked_in_at,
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
    // Clinical documents: discharge summaries, pathology and medical reports, newest first
    query(
      `SELECT * FROM (
         SELECT 'discharge' AS kind, ds.id, ds.discharged_at AS at, ds.final_diagnosis AS title,
                concat_ws(E'\n\n', 'Reason for admission: ' || ds.admission_reason, 'Hospital course: ' || ds.hospital_course, 'Procedures: ' || ds.procedures,
                          'Medications on discharge: ' || ds.discharge_medications, 'Follow-up: ' || ds.follow_up, 'Condition at discharge: ' || ds.condition_at_discharge) AS body,
                f.name AS facility_name, u.first_name || ' ' || u.last_name AS author
         FROM discharge_summaries ds LEFT JOIN facilities f ON f.id = ds.facility_id LEFT JOIN users u ON u.id = ds.doctor_id WHERE ds.patient_id = $1
         UNION ALL
         SELECT 'pathology', p.id, COALESCE(p.reported_at, p.collected_at), p.specimen || ': ' || p.diagnosis,
                concat_ws(E'\n\n', 'Procedure: ' || p.procedure, 'Gross: ' || p.gross, 'Microscopic: ' || p.microscopic, 'Diagnosis: ' || p.diagnosis),
                f.name, p.pathologist
         FROM pathology_reports p LEFT JOIN facilities f ON f.id = p.facility_id WHERE p.patient_id = $1
         UNION ALL
         SELECT 'report', m.id, m.issued_at, m.title || COALESCE(' (' || m.report_number || ')', ''), m.details, f.name, u.first_name || ' ' || u.last_name
         FROM medical_reports m LEFT JOIN facilities f ON f.id = m.facility_id LEFT JOIN users u ON u.id = m.doctor_id WHERE m.patient_id = $1
       ) d ORDER BY at DESC LIMIT 40`,
      [patientId]
    ),
  ]);

  if (!patient.rows[0]) return null;
  // What the patient wrote themselves: shown to clinicians, always labelled as patient-entered
  const [emergencyNotes, sideEffects, patientDocuments, devices, optical, donations] = await Promise.all([
    query("SELECT id, subject, body, updated_at FROM emergency_notes WHERE patient_id = $1 ORDER BY updated_at DESC", [patientId]),
    query("SELECT id, medicine, effect, severity, started_on, ended_on, note FROM medication_side_effects WHERE patient_id = $1 ORDER BY started_on DESC LIMIT 20", [patientId]),
    query("SELECT id, title, kind, document_date, file_url, file_type, note, created_at FROM patient_documents WHERE patient_id = $1 ORDER BY COALESCE(document_date, created_at::date) DESC LIMIT 30", [patientId]),
    query(`SELECT x.*, f.name AS facility_name FROM medical_devices x LEFT JOIN facilities f ON f.id = x.facility_id
           WHERE x.patient_id = $1 ORDER BY (x.removed_at IS NULL) DESC, x.implanted_at DESC NULLS LAST`, [patientId]),
    query(`SELECT x.*, f.name AS facility_name FROM optical_prescriptions x LEFT JOIN facilities f ON f.id = x.facility_id
           WHERE x.patient_id = $1 ORDER BY x.prescribed_at DESC LIMIT 5`, [patientId]),
    query("SELECT kind, organs, declared_at FROM donation_declarations WHERE patient_id = $1 AND withdrawn_at IS NULL", [patientId]),
  ]);
  return {
    patientEntered: { emergencyNotes: emergencyNotes.rows, sideEffects: sideEffects.rows, documents: patientDocuments.rows },
    devices: devices.rows,
    optical: optical.rows,
    donations: donations.rows,
    patient: patient.rows[0],
    diagnoses: diagnoses.rows,
    medications: medications.rows,
    allergies: allergies.rows,
    labResults: labResults.rows,
    vaccinations: vaccinations.rows,
    vitals: vitals.rows,
    visits: visits.rows,
    imaging: imaging.rows,
    documents: documents.rows,
  };
}
