import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { sendSMS } from "@/lib/sms";
import { appointmentCreateSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";
import { format } from "date-fns";

interface AppointmentRow {
  id: string;
  patient_id: string;
  doctor_id: string;
  type: string;
  status: string;
  scheduled_at: string;
  duration_mins: number;
  reason: string;
  reminder_sent: boolean;
  doctor_first_name: string;
  doctor_last_name: string;
  specialization: string;
  hospital: string | null;
}

/** SMS + in-app reminders for appointments within the next 24 hours. */
async function sendDueReminders(patientId: string, phone: string) {
  const due = await query<AppointmentRow>(
    `SELECT a.id, a.scheduled_at, a.type, u.first_name AS doctor_first_name, u.last_name AS doctor_last_name,
            d.specialization, d.hospital, a.patient_id, a.doctor_id, a.status, a.duration_mins, a.reason, a.reminder_sent
     FROM appointments a
     JOIN doctors d ON a.doctor_id = d.id
     JOIN users u ON d.user_id = u.id
     WHERE a.patient_id = $1
       AND a.status IN ('pending','confirmed')
       AND a.reminder_sent = FALSE
       AND a.scheduled_at BETWEEN NOW() AND NOW() + INTERVAL '24 hours'`,
    [patientId]
  );

  for (const appt of due.rows) {
    const when = format(new Date(appt.scheduled_at), "d MMM 'at' HH:mm");
    await sendSMS(
      phone,
      `Reminder: your ${appt.type} appointment with Dr. ${appt.doctor_first_name} ${appt.doctor_last_name} is ${when}.`
    );
    await createNotification(
      patientId,
      "appointment_reminder",
      "Appointment tomorrow",
      `Your ${appt.type} appointment with Dr. ${appt.doctor_first_name} ${appt.doctor_last_name} is scheduled for ${when}.`,
      { appointmentId: appt.id }
    );
    await query("UPDATE appointments SET reminder_sent = TRUE WHERE id = $1", [appt.id]);
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    await sendDueReminders(session.user.id, session.user.phone);

    const result = await query<AppointmentRow>(
      `SELECT a.*, u.first_name AS doctor_first_name, u.last_name AS doctor_last_name,
              d.specialization, d.hospital, f.name AS facility_name, f.type AS facility_type,
              (SELECT COUNT(*)::int FROM reviews r WHERE r.appointment_id = a.id) AS review_count
       FROM appointments a
       JOIN doctors d ON a.doctor_id = d.id
       JOIN users u ON d.user_id = u.id
       LEFT JOIN facilities f ON f.id = COALESCE(a.facility_id, d.facility_id)
       WHERE a.patient_id = $1
       ORDER BY a.scheduled_at DESC`,
      [session.user.id]
    );

    await logAudit(session.user.id, "VIEW_APPOINTMENTS", "appointments", null, req);
    return ok(result.rows);
  } catch (err) {
    console.error("Appointments GET error:", err);
    return fail("Server error", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const [body, err] = await parseBody(req, appointmentCreateSchema);
    if (err) return err;

    const scheduledAt = new Date(body.scheduledAt);
    if (scheduledAt.getTime() <= Date.now()) return fail("Appointment time must be in the future", 400);

    const doctor = await query<{ id: string; user_id: string; first_name: string; last_name: string; telemedicine: boolean; in_person: boolean }>(
      `SELECT d.id, d.user_id, d.telemedicine, d.in_person, u.first_name, u.last_name
       FROM doctors d JOIN users u ON d.user_id = u.id
       WHERE d.id = $1 AND d.is_active = TRUE`,
      [body.doctorId]
    );
    if (!doctor.rows[0]) return fail("Doctor not found", 404);
    if (body.type === "telemedicine" && !doctor.rows[0].telemedicine) return fail("This doctor does not offer telemedicine visits", 400);
    if (body.type === "in-person" && !doctor.rows[0].in_person) return fail("This doctor does not offer in-person visits", 400);

    // Slot must still be free
    const clash = await query(
      `SELECT 1 FROM appointments
       WHERE doctor_id = $1 AND status != 'cancelled' AND scheduled_at = $2`,
      [body.doctorId, scheduledAt.toISOString()]
    );
    if (clash.rows.length > 0) return fail("That time slot has just been taken — please pick another", 409);

    const inserted = await query<{ id: string; scheduled_at: string }>(
      `INSERT INTO appointments (patient_id, doctor_id, type, scheduled_at, reason, duration_mins, status, facility_id)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', (SELECT facility_id FROM doctors WHERE id = $2)) RETURNING *`,
      [session.user.id, body.doctorId, body.type, scheduledAt.toISOString(), body.reason, body.durationMins]
    );
    const appt = inserted.rows[0];
    const when = format(new Date(appt.scheduled_at), "EEEE d MMM 'at' HH:mm");
    const drName = `Dr. ${doctor.rows[0].first_name} ${doctor.rows[0].last_name}`;

    await logAudit(session.user.id, "BOOK_APPOINTMENT", "appointments", appt.id, req);

    // Confirmations: SMS to patient, in-app notifications to both parties
    sendSMS(session.user.phone, `eHealth: your ${body.type} appointment with ${drName} is booked for ${when}. We'll remind you before the visit.`).catch(() => {});
    await createNotification(session.user.id, "appointment_booked", "Appointment booked",
      `Your ${body.type} appointment with ${drName} is booked for ${when} (pending confirmation).`, { appointmentId: appt.id });
    await createNotification(doctor.rows[0].user_id, "appointment_booked", "New appointment",
      `${session.user.firstName} ${session.user.lastName} booked a ${body.type} appointment for ${when}.`, { appointmentId: appt.id });

    return ok(appt, { status: 201, message: "Appointment booked" });
  } catch (err) {
    console.error("Appointments POST error:", err);
    return fail("Server error", 500);
  }
}
