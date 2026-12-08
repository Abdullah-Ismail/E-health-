// Shared helpers for clinical documents written in the app (discharge
// summaries, medical reports, vaccinations, pathology).
import { query } from "@/lib/db";

/** A visit of this patient at this facility (or null). */
export async function visitAtFacility(appointmentId: string, patientId: string, facilityId: string | null) {
  const r = await query<{ id: string; scheduled_at: string; encounter_type: string | null; facility_id: string | null; doctor_specialization: string }>(
    `SELECT a.id, a.scheduled_at, a.encounter_type, COALESCE(a.facility_id, d.facility_id) AS facility_id, d.specialization AS doctor_specialization
     FROM appointments a JOIN doctors d ON d.id = a.doctor_id
     WHERE a.id = $1 AND a.patient_id = $2 AND ($3::uuid IS NULL OR COALESCE(a.facility_id, d.facility_id) = $3)`,
    [appointmentId, patientId, facilityId]
  );
  return r.rows[0] ?? null;
}

/** Document numbers like MR-RAF-GTH-2026-000123 (per facility, per year). */
export async function nextDocumentNumber(prefix: string, table: "medical_reports" | "pathology_reports", column: "report_number" | "accession_number", facilityId: string | null) {
  const code = facilityId ? (await query<{ code: string }>("SELECT code FROM facilities WHERE id = $1", [facilityId])).rows[0]?.code ?? "NAT" : "NAT";
  const year = new Date().getFullYear();
  const like = `${prefix}-${code}-${year}-%`;
  const r = await query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${table} WHERE ${column} LIKE $1`, [like]);
  return `${prefix}-${code}-${year}-${String(r.rows[0].n + 1).padStart(6, "0")}`;
}

export const REPORT_TITLES: Record<string, string> = {
  sick_leave: "Sick leave",
  fitness: "Fitness certificate",
  driving_licence: "Medical report for a driving licence",
  disability: "Disability report",
  hajj: "Hajj and Umrah fitness certificate",
};
