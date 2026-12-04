import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireFacilityStaff, facilityHasCareRelationship } from "@/lib/facility";
import { visitAtFacility, nextDocumentNumber } from "@/lib/clinical-docs";
import { createNotification } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { pathologyReportSchema } from "@/lib/validation-doctor";

/**
 * Enter a pathology (histopathology / cytology) report from the facility's
 * system. A public laboratory may enter reports for specimens sent from any
 * facility; other facilities only for their own patients.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Patient not found", 404);
    const patient = await query("SELECT 1 FROM users WHERE id = $1 AND role = 'patient'", [params.id]);
    if (!patient.rows[0]) return fail("Patient not found", 404);
    if (staff.facilityType !== "lab" && !(await facilityHasCareRelationship(staff.facilityId, params.id))) return fail("This patient has no visit at your facility", 403);
    const [body, err] = await parseBody(req, pathologyReportSchema);
    if (err) return err;
    if (body.appointmentId && !(await visitAtFacility(body.appointmentId, params.id, staff.facilityType === "lab" ? null : staff.facilityId))) {
      return fail("That visit isn't this patient's visit at your facility", 400);
    }
    const accession = await nextDocumentNumber("PATH", "pathology_reports", "accession_number", staff.facilityId);
    const ins = await query<{ id: string }>(
      `INSERT INTO pathology_reports (patient_id, appointment_id, facility_id, accession_number, specimen, procedure, collected_at, reported_at,
         gross, microscopic, diagnosis, pathologist, status, recorded_by, doctor_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,
         (SELECT d.user_id FROM appointments a JOIN doctors d ON d.id = a.doctor_id WHERE a.id = $2)) RETURNING id`,
      [params.id, body.appointmentId || null, staff.facilityId, accession, body.specimen, body.procedure || null, body.collectedAt,
       body.status === "final" ? (body.reportedAt || new Date().toISOString()) : null, body.gross || null, body.microscopic || null,
       body.diagnosis, body.pathologist || null, body.status, session.user.id]
    );
    await logAudit(session.user.id, "RECORD_PATHOLOGY", "pathology_reports", ins.rows[0].id, req, { patientId: params.id, facilityId: staff.facilityId });
    await createNotification(params.id, "lab_result", `Pathology report from ${staff.facilityName}`,
      body.status === "final" ? `Your pathology report (${body.specimen}) is ready. Please discuss it with your doctor.` : `Your specimen (${body.specimen}) was received; the report is pending.`,
      { pathologyReportId: ins.rows[0].id });
    return ok({ id: ins.rows[0].id, accessionNumber: accession }, { status: 201, message: `Pathology report ${accession} saved` });
  } catch (e) {
    console.error("Pathology report error:", e);
    return fail("Server error", 500);
  }
}
