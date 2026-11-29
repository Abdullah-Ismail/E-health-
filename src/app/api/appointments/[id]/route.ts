import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { sendSMS } from "@/lib/sms";
import { appointmentUpdateSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";
import { format } from "date-fns";

interface ApptRow {
  id: string;
  patient_id: string;
  doctor_id: string;
  status: string;
  type: string;
  scheduled_at: string;
  doctor_user_id: string;
  doctor_first_name: string;
  doctor_last_name: string;
  patient_phone: string;
}

async function loadAppointment(id: string): Promise<ApptRow | null> {
  const result = await query<ApptRow>(
    `SELECT a.id, a.patient_id, a.doctor_id, a.status, a.type, a.scheduled_at,
            d.user_id AS doctor_user_id, u.first_name AS doctor_first_name, u.last_name AS doctor_last_name,
            p.phone AS patient_phone
     FROM appointments a
     JOIN doctors d ON a.doctor_id = d.id
     JOIN users u ON d.user_id = u.id
     JOIN users p ON a.patient_id = p.id
     WHERE a.id = $1`,
    [id]
  );
  return result.rows[0] ?? null;
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const appt = await loadAppointment(params.id);
    if (!appt) return fail("Appointment not found", 404);
    if (appt.patient_id !== session.user.id && appt.doctor_user_id !== session.user.id) {
      return fail("Forbidden", 403);
    }

    await logAudit(session.user.id, "VIEW_APPOINTMENT", "appointments", appt.id, req);
    return ok(appt);
  } catch (err) {
    console.error("Appointment GET error:", err);
    return fail("Server error", 500);
  }
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const [body, err] = await parseBody(req, appointmentUpdateSchema);
    if (err) return err;

    const appt = await loadAppointment(params.id);
    if (!appt) return fail("Appointment not found", 404);
    if (appt.patient_id !== session.user.id && appt.doctor_user_id !== session.user.id) {
      return fail("Forbidden", 403);
    }

    if (body.status === "cancelled") {
      if (appt.status === "cancelled") return fail("Appointment is already cancelled", 400);
      if (appt.status === "completed") return fail("Completed appointments cannot be cancelled", 400);

      const msUntil = new Date(appt.scheduled_at).getTime() - Date.now();
      if (msUntil < 2 * 60 * 60 * 1000) {
        return fail("Appointments can only be cancelled more than 2 hours in advance", 400);
      }

      const updated = await query(
        "UPDATE appointments SET status = 'cancelled' WHERE id = $1 RETURNING *",
        [appt.id]
      );

      const when = format(new Date(appt.scheduled_at), "d MMM 'at' HH:mm");
      const drName = `Dr. ${appt.doctor_first_name} ${appt.doctor_last_name}`;

      await logAudit(session.user.id, "CANCEL_APPOINTMENT", "appointments", appt.id, req);
      sendSMS(appt.patient_phone, `eHealth: your appointment with ${drName} on ${when} has been cancelled.`).catch(() => {});
      await createNotification(appt.patient_id, "appointment_cancelled", "Appointment cancelled",
        `Your appointment with ${drName} on ${when} was cancelled.`, { appointmentId: appt.id });
      await createNotification(appt.doctor_user_id, "appointment_cancelled", "Appointment cancelled",
        `The appointment on ${when} was cancelled by the patient.`, { appointmentId: appt.id });

      return ok(updated.rows[0], { message: "Appointment cancelled" });
    }

    return fail("Unsupported status change", 400);
  } catch (err) {
    console.error("Appointment PATCH error:", err);
    return fail("Server error", 500);
  }
}
