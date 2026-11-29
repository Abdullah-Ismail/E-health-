import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getDoctorProfile } from "@/lib/doctor";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { ok, fail, parseBody } from "@/lib/api";
import { checkInCreateSchema } from "@/lib/validation-doctor";
import { todaysBookingsAt } from "@/lib/check-in";
import { format } from "date-fns";

/** Today's check-ins at the signed-in doctor's facility (front-desk queue). */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Providers only", 403);
    const profile = await getDoctorProfile(session.user.id);
    if (!profile?.facilityId) return ok({ facility: null, items: [] });

    const r = await query(
      `SELECT a.id, a.patient_id, a.checked_in_at, a.encounter_type, a.reason, a.status,
              p.first_name, p.last_name, p.gender, EXTRACT(YEAR FROM AGE(p.date_of_birth))::int AS age,
              du.first_name AS doctor_first_name, du.last_name AS doctor_last_name, d.specialization
       FROM appointments a
       JOIN users p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN users du ON du.id = d.user_id
       WHERE a.facility_id = $1 AND a.checked_in_at::date = CURRENT_DATE
       ORDER BY a.checked_in_at DESC
       LIMIT 50`,
      [profile.facilityId]
    );
    return ok({ facility: { id: profile.facilityId, name: profile.facilityName }, items: r.rows });
  } catch (err) {
    console.error("Check-in GET error:", err);
    return fail("Server error", 500);
  }
}

/**
 * Check a patient in at the signed-in doctor's facility.
 *
 *  - If the patient has a visit booked here today, that booking is marked as
 *    arrived (checked_in_at) and confirmed.
 *  - Otherwise a walk-in visit is created now, with the checking doctor as the
 *    treating doctor and the chosen encounter type (outpatient / emergency).
 *
 * Either way the patient now has a visit at this facility, which is what opens
 * their chart to this facility's care team (rule 2 in doctorCanAccessPatient).
 * Audit-logged; the patient is notified so an unexpected check-in is visible.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Providers only", 403);

    const profile = await getDoctorProfile(session.user.id);
    if (!profile?.facilityId) return fail("You are not assigned to a facility, so you can't check patients in", 403);

    const [body, err] = await parseBody(req, checkInCreateSchema);
    if (err) return err;

    // The ID typed at the desk must belong to the patient being checked in.
    const pr = await query<{ id: string; first_name: string; last_name: string }>(
      `SELECT id, first_name, last_name FROM users WHERE id = $1 AND national_id = $2 AND role = 'patient'`,
      [body.patientId, body.nationalId]
    );
    const patient = pr.rows[0];
    if (!patient) return fail("National ID does not match this patient", 400);

    const facilityName = profile.facilityName || "the facility";
    const staffName = `Dr. ${session.user.firstName} ${session.user.lastName}`;
    let visitId: string;
    let mode: "booked" | "walk-in" | "already";
    let notifyDoctorUserId: string | null = null;

    const bookings = await todaysBookingsAt(patient.id, profile.facilityId);

    if (body.appointmentId) {
      const booking = bookings.find((b) => b.id === body.appointmentId);
      if (!booking) return fail("That booking can't be checked in here today", 400);
      if (booking.checked_in_at) {
        visitId = booking.id; mode = "already";
      } else {
        await query(
          `UPDATE appointments
           SET status = 'confirmed', checked_in_at = NOW(), checked_in_by = $2,
               encounter_type = CASE WHEN $3 = 'emergency' THEN 'emergency' ELSE encounter_type END
           WHERE id = $1`,
          [booking.id, session.user.id, body.encounterType]
        );
        visitId = booking.id; mode = "booked";
        if (booking.doctor_user_id !== session.user.id) notifyDoctorUserId = booking.doctor_user_id;
      }
    } else {
      // Don't open a second walk-in for someone already checked in here today.
      const existing = await query<{ id: string }>(
        `SELECT id FROM appointments
         WHERE patient_id = $1 AND facility_id = $2 AND checked_in_at::date = CURRENT_DATE
           AND status IN ('pending','confirmed')
         ORDER BY checked_in_at DESC LIMIT 1`,
        [patient.id, profile.facilityId]
      );
      if (existing.rows[0]) {
        visitId = existing.rows[0].id; mode = "already";
      } else {
        const ins = await query<{ id: string }>(
          `INSERT INTO appointments (patient_id, doctor_id, type, status, scheduled_at, duration_mins, reason, notes,
                                     facility_id, encounter_type, checked_in_at, checked_in_by)
           VALUES ($1, $2, 'in-person', 'confirmed', NOW(), 30, $3, $4, $5, $6, NOW(), $7)
           RETURNING id`,
          [patient.id, profile.doctorId, body.reason, "Walk-in: checked in at the front desk by national ID.",
           profile.facilityId, body.encounterType, session.user.id]
        );
        visitId = ins.rows[0].id; mode = "walk-in";
      }
    }

    if (mode !== "already") {
      await logAudit(session.user.id, "CHECK_IN_PATIENT", "appointments", visitId, req, {
        patientId: patient.id, facilityId: profile.facilityId, mode, encounterType: body.encounterType,
      });
      const when = format(new Date(), "HH:mm");
      await createNotification(patient.id, "appointment_checked_in", `Checked in at ${facilityName}`,
        `You were checked in at ${facilityName} at ${when} by ${staffName}${body.encounterType === "emergency" ? " (emergency)" : ""}. ` +
        `Your health record is now open to the care team there. If this wasn't you, contact the facility or the ministry helpline.`,
        { appointmentId: visitId, facilityId: profile.facilityId });
      if (notifyDoctorUserId) {
        await createNotification(notifyDoctorUserId, "appointment_checked_in", "Patient arrived",
          `${patient.first_name} ${patient.last_name} has checked in for their appointment (${when}).`, { appointmentId: visitId });
      }
    }

    return ok(
      { visitId, patientId: patient.id, mode },
      { status: mode === "walk-in" ? 201 : 200, message: mode === "already" ? "Already checked in today" : "Patient checked in" }
    );
  } catch (err) {
    console.error("Check-in POST error:", err);
    return fail("Server error", 500);
  }
}
