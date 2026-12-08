// Read models for the patient portal sections (My Visits, Radiology, Epicrisis …).
// Used by the server-rendered pages under /dashboard and by GET /api/health-records/[section].
import { query } from "@/lib/db";

export interface VisitRow {
  id: string;
  scheduled_at: string;
  status: string;
  encounter_type: string;
  type: string;
  reason: string;
  notes: string | null;
  department: string;
  doctor_name: string;
  facility_name: string | null;
  facility_type: string | null;
  facility_ownership: string | null;
  diagnoses: { icd_code: string; description: string; status: string }[];
  medications: { name: string; dosage: string; frequency: string }[];
  labs: { test_name: string; value: string; unit: string | null; status: string | null }[];
  imaging: { id: string; modality: string; study_name: string; impression: string | null }[];
  epicrisis_id: string | null;
  report_count: number;
  rating: { stars: number; comment: string | null } | null;
}

/** Past (completed) visits with everything recorded in each one. */
export async function getVisits(patientId: string, opts: { limit?: number; encounter?: string } = {}) {
  const params: unknown[] = [patientId];
  let filter = "";
  if (opts.encounter) { params.push(opts.encounter); filter = `AND a.encounter_type = $${params.length}`; }
  params.push(opts.limit ?? 200);
  const r = await query<VisitRow>(
    `SELECT a.id, a.scheduled_at, a.status, COALESCE(a.encounter_type, 'outpatient') AS encounter_type, a.type, a.reason, a.notes,
            d.specialization AS department, u.first_name || ' ' || u.last_name AS doctor_name,
            f.name AS facility_name, f.type AS facility_type, f.ownership AS facility_ownership,
            COALESCE((SELECT json_agg(json_build_object('icd_code', x.icd_code, 'description', x.description, 'status', x.status))
                      FROM diagnoses x WHERE x.appointment_id = a.id), '[]') AS diagnoses,
            COALESCE((SELECT json_agg(json_build_object('name', m.name, 'dosage', m.dosage, 'frequency', m.frequency))
                      FROM medications m WHERE m.appointment_id = a.id), '[]') AS medications,
            COALESCE((SELECT json_agg(json_build_object('test_name', l.test_name, 'value', l.value, 'unit', l.unit, 'status', l.status))
                      FROM lab_results l WHERE l.appointment_id = a.id), '[]') AS labs,
            COALESCE((SELECT json_agg(json_build_object('id', i.id, 'modality', i.modality, 'study_name', i.study_name, 'impression', i.impression))
                      FROM imaging_studies i WHERE i.appointment_id = a.id), '[]') AS imaging,
            (SELECT ds.id FROM discharge_summaries ds WHERE ds.appointment_id = a.id) AS epicrisis_id,
            (SELECT COUNT(*)::int FROM medical_reports mr WHERE mr.appointment_id = a.id) AS report_count,
            (SELECT json_build_object('stars', vr.stars, 'comment', vr.comment) FROM visit_ratings vr WHERE vr.appointment_id = a.id) AS rating
     FROM appointments a
     JOIN doctors d ON d.id = a.doctor_id
     JOIN users u ON u.id = d.user_id
     LEFT JOIN facilities f ON f.id = a.facility_id
     WHERE a.patient_id = $1 AND a.status = 'completed' ${filter}
     ORDER BY a.scheduled_at DESC
     LIMIT $${params.length}`,
    params
  );
  return r.rows;
}

export interface UpcomingRow {
  id: string; scheduled_at: string; status: string; type: string; reason: string;
  department: string; doctor_name: string; facility_name: string | null;
}
export async function getUpcoming(patientId: string, limit = 10) {
  const r = await query<UpcomingRow>(
    `SELECT a.id, a.scheduled_at, a.status, a.type, a.reason, d.specialization AS department,
            u.first_name || ' ' || u.last_name AS doctor_name, f.name AS facility_name
     FROM appointments a JOIN doctors d ON d.id = a.doctor_id JOIN users u ON u.id = d.user_id
     LEFT JOIN facilities f ON f.id = a.facility_id
     WHERE a.patient_id = $1 AND a.status IN ('pending','confirmed') AND a.scheduled_at > NOW()
     ORDER BY a.scheduled_at ASC LIMIT $2`,
    [patientId, limit]
  );
  return r.rows;
}

export interface FamilyPhysician {
  doctor_id: string; user_id: string; name: string; specialization: string; gender: string;
  facility_name: string | null; facility_phone: string | null; facility_address: string | null;
  experience_years: number | null; languages: string[] | null; last_visit: string | null;
}
export async function getFamilyPhysician(patientId: string) {
  const r = await query<FamilyPhysician>(
    `SELECT d.id AS doctor_id, du.id AS user_id, du.first_name || ' ' || du.last_name AS name, d.specialization, du.gender,
            f.name AS facility_name, f.phone AS facility_phone, f.address AS facility_address, d.experience_years, d.languages,
            (SELECT MAX(a.scheduled_at) FROM appointments a WHERE a.patient_id = p.id AND a.doctor_id = d.id AND a.status = 'completed') AS last_visit
     FROM users p JOIN doctors d ON d.id = p.family_doctor_id JOIN users du ON du.id = d.user_id
     LEFT JOIN facilities f ON f.id = d.facility_id
     WHERE p.id = $1`,
    [patientId]
  );
  return r.rows[0] ?? null;
}

export interface DiseaseRow {
  id: string; icd_code: string; description: string; severity: string | null; status: string;
  diagnosed_at: string; notes: string | null; doctor_name: string | null; facility_name: string | null;
}
export async function getDiseases(patientId: string) {
  const r = await query<DiseaseRow>(
    `SELECT x.id, x.icd_code, x.description, x.severity, x.status, x.diagnosed_at, x.notes,
            u.first_name || ' ' || u.last_name AS doctor_name, f.name AS facility_name
     FROM diagnoses x LEFT JOIN users u ON u.id = x.doctor_id LEFT JOIN facilities f ON f.id = x.facility_id
     WHERE x.patient_id = $1 ORDER BY x.diagnosed_at DESC`,
    [patientId]
  );
  return r.rows;
}

export interface LabRow {
  id: string; test_name: string; value: string; unit: string | null; reference_range: string | null;
  status: string | null; tested_at: string; lab_name: string | null; facility_name: string | null; loinc_code: string | null;
}
export async function getLabs(patientId: string) {
  const r = await query<LabRow>(
    `SELECT l.id, l.test_name, l.value, l.unit, l.reference_range, l.status, l.tested_at, l.lab_name, l.loinc_code, f.name AS facility_name
     FROM lab_results l LEFT JOIN facilities f ON f.id = l.facility_id
     WHERE l.patient_id = $1 ORDER BY l.tested_at DESC`,
    [patientId]
  );
  return r.rows;
}

export interface ImagingRow {
  id: string; accession_number: string | null; modality: string; body_part: string | null; study_name: string;
  performed_at: string; findings: string | null; impression: string | null; radiologist: string | null; status: string;
  facility_name: string | null; ordered_by: string | null;
}
export async function getImaging(patientId: string) {
  const r = await query<ImagingRow>(
    `SELECT i.id, i.accession_number, i.modality, i.body_part, i.study_name, i.performed_at, i.findings, i.impression, i.radiologist, i.status,
            f.name AS facility_name, u.first_name || ' ' || u.last_name AS ordered_by
     FROM imaging_studies i LEFT JOIN facilities f ON f.id = i.facility_id LEFT JOIN users u ON u.id = i.doctor_id
     WHERE i.patient_id = $1 ORDER BY i.performed_at DESC`,
    [patientId]
  );
  return r.rows;
}

export interface PathologyRow {
  id: string; accession_number: string | null; specimen: string; procedure: string | null; collected_at: string;
  reported_at: string | null; gross: string | null; microscopic: string | null; diagnosis: string; pathologist: string | null;
  status: string; facility_name: string | null; ordered_by: string | null;
}
export async function getPathology(patientId: string) {
  const r = await query<PathologyRow>(
    `SELECT p.id, p.accession_number, p.specimen, p.procedure, p.collected_at, p.reported_at, p.gross, p.microscopic, p.diagnosis,
            p.pathologist, p.status, f.name AS facility_name, u.first_name || ' ' || u.last_name AS ordered_by
     FROM pathology_reports p LEFT JOIN facilities f ON f.id = p.facility_id LEFT JOIN users u ON u.id = p.doctor_id
     WHERE p.patient_id = $1 ORDER BY p.collected_at DESC`,
    [patientId]
  );
  return r.rows;
}

export interface EpicrisisRow {
  id: string; department: string | null; admitted_at: string; discharged_at: string; admission_reason: string;
  final_diagnosis: string; hospital_course: string | null; procedures: string | null; discharge_medications: string | null;
  follow_up: string | null; condition_at_discharge: string | null; facility_name: string | null; doctor_name: string | null;
}
export async function getEpicrises(patientId: string) {
  const r = await query<EpicrisisRow>(
    `SELECT ds.id, ds.department, ds.admitted_at, ds.discharged_at, ds.admission_reason, ds.final_diagnosis, ds.hospital_course,
            ds.procedures, ds.discharge_medications, ds.follow_up, ds.condition_at_discharge,
            f.name AS facility_name, u.first_name || ' ' || u.last_name AS doctor_name
     FROM discharge_summaries ds LEFT JOIN facilities f ON f.id = ds.facility_id LEFT JOIN users u ON u.id = ds.doctor_id
     WHERE ds.patient_id = $1 ORDER BY ds.admitted_at DESC`,
    [patientId]
  );
  return r.rows;
}

export interface ReportRow {
  id: string; report_number: string | null; report_type: string; title: string; issued_at: string;
  start_date: string | null; end_date: string | null; days: number | null; details: string | null;
  facility_name: string | null; doctor_name: string | null;
}
export async function getReports(patientId: string) {
  const r = await query<ReportRow>(
    `SELECT m.id, m.report_number, m.report_type, m.title, m.issued_at, m.start_date, m.end_date, m.days, m.details,
            f.name AS facility_name, u.first_name || ' ' || u.last_name AS doctor_name
     FROM medical_reports m LEFT JOIN facilities f ON f.id = m.facility_id LEFT JOIN users u ON u.id = m.doctor_id
     WHERE m.patient_id = $1 ORDER BY m.issued_at DESC`,
    [patientId]
  );
  return r.rows;
}

export interface ScreeningRow {
  id: string; program: string; test_name: string; performed_at: string; result: string; result_text: string | null;
  next_due_date: string | null; facility_name: string | null;
}
export async function getScreenings(patientId: string) {
  const r = await query<ScreeningRow>(
    `SELECT s.id, s.program, s.test_name, s.performed_at, s.result, s.result_text, s.next_due_date, f.name AS facility_name
     FROM screenings s LEFT JOIN facilities f ON f.id = s.facility_id
     WHERE s.patient_id = $1 ORDER BY s.performed_at DESC`,
    [patientId]
  );
  return r.rows;
}
