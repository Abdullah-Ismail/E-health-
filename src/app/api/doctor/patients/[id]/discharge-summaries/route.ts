import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { doctorCanAccessPatient, getDoctorProfile } from "@/lib/doctor";
import { visitAtFacility } from "@/lib/clinical-docs";
import { createNotification } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { dischargeSummarySchema } from "@/lib/validation-doctor";

/**
 * Write the discharge summary (epicrisis) for an admission at the doctor's
 * hospital. The visit becomes an admission ("inpatient", completed). The
 * patient and their family doctor see it at once.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);
    if (!(await doctorCanAccessPatient(session.user.id, params.id))) return fail("Forbidden", 403);
    const [body, err] = await parseBody(req, dischargeSummarySchema);
    if (err) return err;

    const profile = await getDoctorProfile(session.user.id);
    if (!profile?.facilityId) return fail("You are not assigned to a hospital", 403);
    const visit = await visitAtFacility(body.appointmentId, params.id, profile.facilityId);
    if (!visit) return fail("That visit isn't this patient's visit at your hospital", 400);
    const exists = await query("SELECT 1 FROM discharge_summaries WHERE appointment_id = $1", [visit.id]);
    if (exists.rows[0]) return fail("This admission already has a discharge summary", 409);

    const ins = await query<{ id: string }>(
      `INSERT INTO discharge_summaries (patient_id, doctor_id, appointment_id, facility_id, department, admitted_at, discharged_at,
         admission_reason, final_diagnosis, hospital_course, procedures, discharge_medications, follow_up, condition_at_discharge)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [params.id, session.user.id, visit.id, profile.facilityId, body.department || profile.specialization, body.admittedAt, body.dischargedAt,
       body.admissionReason, body.finalDiagnosis, body.hospitalCourse || null, body.procedures || null, body.dischargeMedications || null,
       body.followUp || null, body.conditionAtDischarge]
    );
    await query(`UPDATE appointments SET encounter_type = 'inpatient', status = 'completed' WHERE id = $1`, [visit.id]);
    await logAudit(session.user.id, "WRITE_DISCHARGE_SUMMARY", "discharge_summaries", ins.rows[0].id, req, { patientId: params.id, facilityId: profile.facilityId });
    await createNotification(params.id, "system", "Your discharge summary is ready",
      `Dr. ${session.user.firstName} ${session.user.lastName} wrote the discharge summary for your stay at ${profile.facilityName}. Open Discharge summaries to read it.`,
      { dischargeSummaryId: ins.rows[0].id });
    // Tell the family doctor too (continuity of care), unless they wrote it
    const fam = await query<{ user_id: string }>(`SELECT d.user_id FROM users u JOIN doctors d ON d.id = u.family_doctor_id WHERE u.id = $1`, [params.id]);
    if (fam.rows[0] && fam.rows[0].user_id !== session.user.id) {
      await createNotification(fam.rows[0].user_id, "system", "Discharge summary for one of your patients",
        `A patient registered with you was discharged from ${profile.facilityName}. The summary is in their record.`, { patientId: params.id });
    }
    return ok({ id: ins.rows[0].id }, { status: 201, message: "Discharge summary saved" });
  } catch (e) {
    console.error("Discharge summary error:", e);
    return fail("Server error", 500);
  }
}
