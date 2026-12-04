import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { doctorCanAccessPatient, getDoctorProfile } from "@/lib/doctor";
import { visitAtFacility } from "@/lib/clinical-docs";
import { createNotification } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { vaccinationRecordSchema } from "@/lib/validation-doctor";

/** Record a vaccine given at the doctor's facility (shows on the patient's vaccine card). */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);
    if (!(await doctorCanAccessPatient(session.user.id, params.id))) return fail("Forbidden", 403);
    const [body, err] = await parseBody(req, vaccinationRecordSchema);
    if (err) return err;
    if (Date.parse(body.administeredAt) > Date.now() + 5 * 60 * 1000) return fail("The date given can't be in the future", 400, { administeredAt: "In the future" });

    const profile = await getDoctorProfile(session.user.id);
    if (body.appointmentId && !(await visitAtFacility(body.appointmentId, params.id, null))) return fail("Unknown visit", 400);
    const ins = await query<{ id: string }>(
      `INSERT INTO vaccinations (patient_id, vaccine_name, dose, administered_at, next_due_date, batch_number, administered_by, location, facility_id, recorded_by, appointment_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [params.id, body.vaccineName, body.dose || null, body.administeredAt, body.nextDueDate || null, body.batchNumber || null,
       `Dr. ${session.user.firstName} ${session.user.lastName}`, profile?.facilityName ?? null, profile?.facilityId ?? null, session.user.id, body.appointmentId || null]
    );
    await logAudit(session.user.id, "RECORD_VACCINATION", "vaccinations", ins.rows[0].id, req, { patientId: params.id });
    await createNotification(params.id, "system", "Vaccination recorded",
      `${body.vaccineName}${body.dose ? ` (${body.dose})` : ""} was added to your vaccine card${profile?.facilityName ? ` by ${profile.facilityName}` : ""}.`, { vaccinationId: ins.rows[0].id });
    return ok({ id: ins.rows[0].id }, { status: 201, message: "Vaccination recorded" });
  } catch (e) {
    console.error("Vaccination record error:", e);
    return fail("Server error", 500);
  }
}
