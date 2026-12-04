import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { format } from "date-fns";

/** Mask all but the last 3 digits of a phone number for identity checks at the desk. */
export function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length <= 3 ? phone : `•••• ••• ${digits.slice(-3)}`;
}

/** Group a 12-digit national ID as 4-4-4 for display. */
export function formatNationalId(id: string): string {
  return /^\d{12}$/.test(id) ? `${id.slice(0, 4)} ${id.slice(4, 8)} ${id.slice(8)}` : id;
}

/** Today's booked visits for a patient at one facility that can still be checked in. */
export async function todaysBookingsAt(patientId: string, facilityId: string) {
  const r = await query<{
    id: string; scheduled_at: string; status: string; reason: string; checked_in_at: string | null;
    specialization: string; doctor_first_name: string; doctor_last_name: string; doctor_user_id: string;
  }>(
    `SELECT a.id, a.scheduled_at, a.status, a.reason, a.checked_in_at, d.specialization,
            u.first_name AS doctor_first_name, u.last_name AS doctor_last_name, u.id AS doctor_user_id
     FROM appointments a
     JOIN doctors d ON d.id = a.doctor_id
     JOIN users u ON u.id = d.user_id
     WHERE a.patient_id = $1
       AND COALESCE(a.facility_id, d.facility_id) = $2
       AND a.status IN ('pending','confirmed')
       AND a.scheduled_at::date = CURRENT_DATE
     ORDER BY a.scheduled_at`,
    [patientId, facilityId]
  );
  return r.rows;
}

// ─── Shared by the doctor front desk (/api/doctor/check-in) and the hospital
// front desk (/api/hospital/check-in). ────────────────────────────────────────

/** Identity-only record for a national ID (never the clinical record). */
export async function lookupPatientIdentity(nationalId: string) {
  const r = await query<{
    id: string; national_id: string; first_name: string; last_name: string; gender: string; date_of_birth: string;
    age: number; district: string | null; phone: string | null; family_doctor: string | null; family_facility: string | null;
  }>(
    `SELECT u.id, u.national_id, u.first_name, u.last_name, u.gender, to_char(u.date_of_birth, 'YYYY-MM-DD') AS date_of_birth, u.district, u.phone,
            EXTRACT(YEAR FROM AGE(u.date_of_birth))::int AS age,
            fu.first_name || ' ' || fu.last_name AS family_doctor, ff.name AS family_facility
     FROM users u
     LEFT JOIN doctors fd ON fd.id = u.family_doctor_id
     LEFT JOIN users fu ON fu.id = fd.user_id
     LEFT JOIN facilities ff ON ff.id = fd.facility_id
     WHERE u.national_id = $1 AND u.role = 'patient'`,
    [nationalId]
  );
  const p = r.rows[0];
  if (!p) return null;
  return {
    id: p.id,
    nationalId: formatNationalId(p.national_id),
    firstName: p.first_name,
    lastName: p.last_name,
    gender: p.gender,
    dateOfBirth: p.date_of_birth,
    age: p.age,
    district: p.district,
    phoneMasked: maskPhone(p.phone),
    familyDoctor: p.family_doctor,
    familyFacility: p.family_facility,
  };
}

export function bookingsForDisplay(bookings: Awaited<ReturnType<typeof todaysBookingsAt>>) {
  return bookings.map((b) => ({
    id: b.id, scheduledAt: b.scheduled_at, status: b.status, reason: b.reason, checkedInAt: b.checked_in_at,
    doctor: `Dr. ${b.doctor_first_name} ${b.doctor_last_name}`, specialization: b.specialization,
  }));
}

/** Today's check-ins at a facility (front-desk queue). */
export async function checkInQueue(facilityId: string) {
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
    [facilityId]
  );
  return r.rows;
}

export interface CheckInInput {
  nationalId: string;
  patientId: string;
  encounterType: "outpatient" | "emergency";
  reason: string;
  appointmentId?: string;
  facilityId: string;
  facilityName: string;
  staffUserId: string;      // who is checking the patient in (audit + checked_in_by)
  staffName: string;        // shown to the patient in the notification
  walkInDoctorId: string;   // doctors.id that a walk-in visit is booked under
}

/**
 * Check a patient in at a facility.
 *
 *  - If the patient has a visit booked here today, that booking is marked as
 *    arrived (checked_in_at) and confirmed.
 *  - Otherwise a walk-in visit is created now under walkInDoctorId with the
 *    chosen encounter type (outpatient / emergency).
 *
 * Either way the patient now has a visit at this facility, which is what opens
 * their chart to this facility. Audit-logged; the patient is notified so an
 * unexpected check-in is visible.
 */
export async function checkInPatient(input: CheckInInput, req: Request):
  Promise<{ ok: true; visitId: string; mode: "booked" | "walk-in" | "already" } | { ok: false; error: string }> {
  // The ID typed at the desk must belong to the patient being checked in.
  const pr = await query<{ id: string; first_name: string; last_name: string }>(
    `SELECT id, first_name, last_name FROM users WHERE id = $1 AND national_id = $2 AND role = 'patient'`,
    [input.patientId, input.nationalId]
  );
  const patient = pr.rows[0];
  if (!patient) return { ok: false, error: "National ID does not match this patient" };

  let visitId: string;
  let mode: "booked" | "walk-in" | "already";
  let notifyDoctorUserId: string | null = null;

  const bookings = await todaysBookingsAt(patient.id, input.facilityId);

  if (input.appointmentId) {
    const booking = bookings.find((b) => b.id === input.appointmentId);
    if (!booking) return { ok: false, error: "That booking can't be checked in here today" };
    if (booking.checked_in_at) {
      visitId = booking.id; mode = "already";
    } else {
      await query(
        `UPDATE appointments
         SET status = 'confirmed', checked_in_at = NOW(), checked_in_by = $2,
             encounter_type = CASE WHEN $3 = 'emergency' THEN 'emergency' ELSE encounter_type END
         WHERE id = $1`,
        [booking.id, input.staffUserId, input.encounterType]
      );
      visitId = booking.id; mode = "booked";
      if (booking.doctor_user_id !== input.staffUserId) notifyDoctorUserId = booking.doctor_user_id;
    }
  } else {
    // Don't open a second walk-in for someone already checked in here today.
    const existing = await query<{ id: string }>(
      `SELECT id FROM appointments
       WHERE patient_id = $1 AND facility_id = $2 AND checked_in_at::date = CURRENT_DATE
         AND status IN ('pending','confirmed')
       ORDER BY checked_in_at DESC LIMIT 1`,
      [patient.id, input.facilityId]
    );
    if (existing.rows[0]) {
      visitId = existing.rows[0].id; mode = "already";
    } else {
      const ins = await query<{ id: string; doctor_user_id: string }>(
        `INSERT INTO appointments (patient_id, doctor_id, type, status, scheduled_at, duration_mins, reason, notes,
                                   facility_id, encounter_type, checked_in_at, checked_in_by)
         VALUES ($1, $2, 'in-person', 'confirmed', NOW(), 30, $3, $4, $5, $6, NOW(), $7)
         RETURNING id, (SELECT user_id FROM doctors WHERE id = $2) AS doctor_user_id`,
        [patient.id, input.walkInDoctorId, input.reason, "Walk-in: checked in at the front desk by national ID.",
         input.facilityId, input.encounterType, input.staffUserId]
      );
      visitId = ins.rows[0].id; mode = "walk-in";
      if (ins.rows[0].doctor_user_id !== input.staffUserId) notifyDoctorUserId = ins.rows[0].doctor_user_id;
    }
  }

  if (mode !== "already") {
    await logAudit(input.staffUserId, "CHECK_IN_PATIENT", "appointments", visitId, req, {
      patientId: patient.id, facilityId: input.facilityId, mode, encounterType: input.encounterType,
    });
    const when = format(new Date(), "HH:mm");
    await createNotification(patient.id, "appointment_checked_in", `Checked in at ${input.facilityName}`,
      `You were checked in at ${input.facilityName} at ${when} by ${input.staffName}${input.encounterType === "emergency" ? " (emergency)" : ""}. ` +
      `Your health record is now open to the care team there. If this wasn't you, contact the facility or the ministry helpline.`,
      { appointmentId: visitId, facilityId: input.facilityId });
    if (notifyDoctorUserId) {
      await createNotification(notifyDoctorUserId, "appointment_checked_in", mode === "walk-in" ? "Walk-in patient assigned to you" : "Patient arrived",
        `${patient.first_name} ${patient.last_name} has checked in${mode === "walk-in" ? `: ${input.reason}` : " for their appointment"} (${when}).`,
        { appointmentId: visitId });
    }
  }

  return { ok: true, visitId, mode };
}
