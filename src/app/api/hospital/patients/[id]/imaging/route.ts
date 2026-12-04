import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireFacilityStaff, facilityHasCareRelationship } from "@/lib/facility";
import { createNotification } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { imagingCreateSchema } from "@/lib/validation-hospital";

/** Record a radiology report (X-ray, CT, MRI…) into the patient's national record. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Patient not found", 404);
    if (!(await facilityHasCareRelationship(staff.facilityId, params.id))) return fail("This patient has no visit at your facility", 403);

    const [body, err] = await parseBody(req, imagingCreateSchema);
    if (err) return err;

    let orderingDoctorUserId: string | null = null;
    if (body.appointmentId) {
      const a = await query<{ doctor_user_id: string }>(
        `SELECT d.user_id AS doctor_user_id FROM appointments a JOIN doctors d ON d.id = a.doctor_id
         WHERE a.id = $1 AND a.patient_id = $2 AND COALESCE(a.facility_id, d.facility_id) = $3`,
        [body.appointmentId, params.id, staff.facilityId]
      );
      if (!a.rows[0]) return fail("That visit isn't this patient's visit at your facility", 400);
      orderingDoctorUserId = a.rows[0].doctor_user_id;
    }

    const performed = new Date(body.performedAt);
    const seq = await query<{ n: number }>(`SELECT COUNT(*)::int + 1 AS n FROM imaging_studies WHERE facility_id = $1`, [staff.facilityId]);
    const accession = `${staff.facilityCode}-${performed.getFullYear()}-${String(seq.rows[0].n).padStart(5, "0")}`;

    const ins = await query<{ id: string }>(
      `INSERT INTO imaging_studies (patient_id, doctor_id, appointment_id, facility_id, accession_number, modality, body_part, study_name,
                                    performed_at, findings, impression, radiologist, status, recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [params.id, orderingDoctorUserId, body.appointmentId || null, staff.facilityId, accession, body.modality, body.bodyPart || null,
       body.studyName, body.performedAt, body.findings || null, body.impression, body.radiologist || null, body.status ?? "final", session.user.id]
    );

    await logAudit(session.user.id, "RECORD_IMAGING", "imaging_studies", ins.rows[0].id, req, { patientId: params.id, facilityId: staff.facilityId });
    await createNotification(params.id, "lab_result", `New ${body.modality} report from ${staff.facilityName}`,
      `${body.studyName} (${accession}) was added to your health record. Any doctor treating you can now see it.`,
      { facilityId: staff.facilityId, imagingId: ins.rows[0].id });

    return ok({ id: ins.rows[0].id, accession }, { status: 201, message: "Report saved to the national record" });
  } catch (err) {
    console.error("Hospital imaging POST error:", err);
    return fail("Server error", 500);
  }
}
