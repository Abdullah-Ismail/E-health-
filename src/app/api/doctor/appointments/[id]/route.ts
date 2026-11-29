import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getDoctorProfile } from "@/lib/doctor";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { doctorAppointmentUpdateSchema } from "@/lib/validation-doctor";
import { ok, fail, parseBody } from "@/lib/api";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);

    const doctor = await getDoctorProfile(session.user.id);
    if (!doctor) return fail("Doctor profile not found", 404);

    const [body, err] = await parseBody(req, doctorAppointmentUpdateSchema);
    if (err) return err;

    const existing = await query<{ id: string; patient_id: string; scheduled_at: string; type: string }>(
      `SELECT id, patient_id, scheduled_at, type FROM appointments WHERE id = $1 AND doctor_id = $2`,
      [params.id, doctor.doctorId]
    );
    if (!existing.rows[0]) return fail("Appointment not found", 404);

    const updated = await query(
      `UPDATE appointments SET status = $1, notes = COALESCE($2, notes) WHERE id = $3 RETURNING *`,
      [body.status, body.notes || null, params.id]
    );

    const label =
      body.status === "confirmed" ? "confirmed" :
      body.status === "completed" ? "marked as completed" : "cancelled";

    await createNotification(
      existing.rows[0].patient_id,
      body.status === "cancelled" ? "appointment_cancelled" : "appointment_confirmed",
      `Appointment ${label}`,
      `Dr. ${session.user.firstName} ${session.user.lastName} has ${label} your ${existing.rows[0].type} appointment.`,
      { appointmentId: params.id }
    );

    await logAudit(session.user.id, "UPDATE_APPOINTMENT_STATUS", "appointments", params.id, req, { status: body.status });
    return ok(updated.rows[0]);
  } catch (err) {
    console.error("Doctor appointment PATCH error:", err);
    return fail("Server error", 500);
  }
}
