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
    `SELECT a.id, a.patient_id, a.checked_in_at, a.encounter_type, a.reason, a.status, a.queue_number, a.triage_level,
            p.first_name, p.last_name, p.gender, EXTRACT(YEAR FROM AGE(p.date_of_birth))::int AS age,
            du.first_name AS doctor_first_name, du.last_name AS doctor_last_name, d.specialization, fp.mrn
     FROM appointments a
     JOIN users p ON p.id = a.patient_id
     LEFT JOIN facility_patients fp ON fp.facility_id = a.facility_id AND fp.patient_id = a.patient_id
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
  /** Proof of identity typed at the desk: the national ID from the card, or the
   *  hospital file number (MRN) from the patient's hospital card. */
  nationalId?: string;
  mrn?: string;
  patientId: string;
  triageLevel?: "red" | "yellow" | "green";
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
  Promise<{ ok: true; visitId: string; mode: "booked" | "walk-in" | "already"; mrn: string; newFile: boolean } | { ok: false; error: string }> {
  // The ID typed at the desk must belong to the patient being checked in.
  let patient: { id: string; first_name: string; last_name: string } | undefined;
  if (input.nationalId) {
    const pr = await query<{ id: string; first_name: string; last_name: string }>(
      `SELECT id, first_name, last_name FROM users WHERE id = $1 AND national_id = $2 AND role = 'patient'`,
      [input.patientId, input.nationalId]
    );
    patient = pr.rows[0];
    if (!patient) return { ok: false, error: "National ID does not match this patient" };
  } else if (input.mrn) {
    const pr = await query<{ id: string; first_name: string; last_name: string }>(
      `SELECT u.id, u.first_name, u.last_name FROM users u
       JOIN facility_patients fp ON fp.patient_id = u.id AND fp.facility_id = $3
       WHERE u.id = $1 AND upper(fp.mrn) = upper($2) AND u.role = 'patient'`,
      [input.patientId, input.mrn, input.facilityId]
    );
    patient = pr.rows[0];
    if (!patient) return { ok: false, error: "File number does not match this patient" };
  } else {
    return { ok: false, error: "Verify the patient with their national ID or hospital file number" };
  }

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
             encounter_type = CASE WHEN $3 = 'emergency' THEN 'emergency' ELSE encounter_type END,
             triage_level = $4,
             queue_number = (SELECT COUNT(*) + 1 FROM appointments q
                             WHERE q.doctor_id = appointments.doctor_id AND q.checked_in_at::date = CURRENT_DATE)
         WHERE id = $1`,
        [booking.id, input.staffUserId, input.encounterType, input.encounterType === "emergency" ? input.triageLevel ?? null : null]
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
                                   facility_id, encounter_type, checked_in_at, checked_in_by, triage_level, queue_number)
         VALUES ($1, $2, 'in-person', 'confirmed', NOW(), 30, $3, $4, $5, $6, NOW(), $7, $8,
                 (SELECT COUNT(*) + 1 FROM appointments q WHERE q.doctor_id = $2 AND q.checked_in_at::date = CURRENT_DATE))
         RETURNING id, (SELECT user_id FROM doctors WHERE id = $2) AS doctor_user_id`,
        [patient.id, input.walkInDoctorId, input.reason, "Walk-in: registered at the front desk.",
         input.facilityId, input.encounterType, input.staffUserId, input.encounterType === "emergency" ? input.triageLevel ?? null : null]
      );
      visitId = ins.rows[0].id; mode = "walk-in";
      if (ins.rows[0].doctor_user_id !== input.staffUserId) notifyDoctorUserId = ins.rows[0].doctor_user_id;
    }
  }

  const file = await ensureFacilityFile(input.facilityId, patient.id, input.staffUserId);

  if (mode !== "already") {
    await logAudit(input.staffUserId, "CHECK_IN_PATIENT", "appointments", visitId, req, {
      patientId: patient.id, facilityId: input.facilityId, mode, encounterType: input.encounterType,
      verifiedBy: input.nationalId ? "national_id" : "mrn", newFile: file.created,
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

  return { ok: true, visitId, mode, mrn: file.mrn, newFile: file.created };
}

/**
 * The patient's file at a facility: returns the existing medical record number,
 * or opens a new file with the next number (FACILITYCODE-000124).
 */
export async function ensureFacilityFile(facilityId: string, patientId: string, staffUserId: string | null) {
  const existing = await query<{ mrn: string }>(
    `SELECT mrn FROM facility_patients WHERE facility_id = $1 AND patient_id = $2`, [facilityId, patientId]);
  if (existing.rows[0]) return { mrn: existing.rows[0].mrn, created: false };
  // The counter update locks the facility row, so two desks can't hand out the same number.
  const ins = await query<{ mrn: string }>(
    `WITH n AS (UPDATE facilities SET mrn_seq = mrn_seq + 1 WHERE id = $1 RETURNING code, mrn_seq)
     INSERT INTO facility_patients (facility_id, patient_id, mrn, registered_by)
     SELECT $1, $2, n.code || '-' || lpad(n.mrn_seq::text, 6, '0'), $3 FROM n
     ON CONFLICT (facility_id, patient_id) DO NOTHING
     RETURNING mrn`,
    [facilityId, patientId, staffUserId]
  );
  if (ins.rows[0]) return { mrn: ins.rows[0].mrn, created: true };
  // Another desk opened it at the same moment
  const again = await query<{ mrn: string }>(
    `SELECT mrn FROM facility_patients WHERE facility_id = $1 AND patient_id = $2`, [facilityId, patientId]);
  return { mrn: again.rows[0].mrn, created: false };
}

/** Everything printed on the visit ticket the patient takes to the clinic or ER. */
export async function visitTicket(visitId: string, facilityId: string) {
  const r = await query(
    `SELECT a.id, a.patient_id, a.scheduled_at, a.checked_in_at, a.reason, a.encounter_type, a.queue_number, a.triage_level, a.status,
            p.first_name, p.last_name, p.gender, p.national_id, EXTRACT(YEAR FROM AGE(p.date_of_birth))::int AS age,
            fp.mrn, f.name AS facility_name, f.name_ar AS facility_name_ar, f.code AS facility_code,
            d.specialization, du.first_name AS doctor_first_name, du.last_name AS doctor_last_name
     FROM appointments a
     JOIN users p ON p.id = a.patient_id
     JOIN doctors d ON d.id = a.doctor_id
     JOIN users du ON du.id = d.user_id
     JOIN facilities f ON f.id = COALESCE(a.facility_id, d.facility_id)
     LEFT JOIN facility_patients fp ON fp.facility_id = f.id AND fp.patient_id = a.patient_id
     WHERE a.id = $1 AND f.id = $2`,
    [visitId, facilityId]
  );
  return r.rows[0] ?? null;
}

// ─── Registration desk search: national ID, name, or hospital file number ────

export interface DeskIdentity {
  id: string; firstName: string; lastName: string; gender: string; dateOfBirth: string; age: number;
  district: string | null; phoneMasked: string | null; familyDoctor: string | null; familyFacility: string | null;
  /** Full ID only when the clerk typed it (or the patient has a file here); otherwise the last 4 digits. */
  nationalId: string;
  nationalIdRevealed: boolean;
  mrn: string | null;      // this facility's file number, if the patient has one
  accountStatus: "active" | "deactivated" | "closed";
}

async function deskIdentities(facilityId: string, where: string, params: unknown[], reveal: (r: { mrn: string | null }) => boolean, limit = 10) {
  const r = await query<{
    id: string; national_id: string; first_name: string; last_name: string; gender: string; date_of_birth: string;
    age: number; district: string | null; phone: string | null; family_doctor: string | null; family_facility: string | null; mrn: string | null;
    account_status: DeskIdentity["accountStatus"];
  }>(
    `SELECT u.id, u.national_id, u.first_name, u.last_name, u.gender, to_char(u.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
            u.district, u.phone, EXTRACT(YEAR FROM AGE(u.date_of_birth))::int AS age,
            fu.first_name || ' ' || fu.last_name AS family_doctor, ff.name AS family_facility, fp.mrn, u.account_status
     FROM users u
     LEFT JOIN doctors fd ON fd.id = u.family_doctor_id
     LEFT JOIN users fu ON fu.id = fd.user_id
     LEFT JOIN facilities ff ON ff.id = fd.facility_id
     LEFT JOIN facility_patients fp ON fp.patient_id = u.id AND fp.facility_id = $1
     WHERE u.role = 'patient' AND (${where})
     ORDER BY (fp.mrn IS NULL), u.last_name, u.first_name, u.date_of_birth
     LIMIT ${limit}`,
    [facilityId, ...params]
  );
  return r.rows.map((p): DeskIdentity => {
    const show = reveal(p);
    return {
      id: p.id, firstName: p.first_name, lastName: p.last_name, gender: p.gender, dateOfBirth: p.date_of_birth, age: p.age,
      district: p.district, phoneMasked: maskPhone(p.phone), familyDoctor: p.family_doctor, familyFacility: p.family_facility,
      nationalId: show ? formatNationalId(p.national_id) : `•••• •••• ${p.national_id.slice(-4)}`,
      nationalIdRevealed: show,
      mrn: p.mrn,
      accountStatus: p.account_status,
    };
  });
}

export type DeskSearchKind = "national_id" | "mrn" | "name";

/**
 * What the clerk typed decides how we search:
 *  - 12 digits → national ID (exact)
 *  - a file number ("RAF-GTH-000123", "GTH-123" or just "123") → this facility's files
 *  - otherwise a name: at least two words (first and family name), each 2+ letters
 * Returns identity only, never the clinical record.
 */
export async function deskSearch(facilityId: string, raw: string):
  Promise<{ ok: true; kind: DeskSearchKind; matches: DeskIdentity[] } | { ok: false; error: string }> {
  const q = raw.trim().replace(/\s+/g, " ").slice(0, 100);
  const digits = q.replace(/[\s-]/g, "");
  if (/^\d{12}$/.test(digits)) {
    return { ok: true, kind: "national_id", matches: await deskIdentities(facilityId, "u.national_id = $2", [digits], () => true) };
  }
  const file = q.match(/^(?:[A-Za-z]+-?)*(\d{1,9})$/);
  if (file) {
    const n = Number(file[1]);
    return {
      ok: true, kind: "mrn",
      matches: await deskIdentities(facilityId, "fp.mrn IS NOT NULL AND substring(fp.mrn from '(\\d+)$')::int = $2", [n], () => true),
    };
  }
  const words = q.split(" ").map((w) => w.replace(/[0-9_.,;:!?()\[\]{}"\/\\@#$%^&*+=<>~`]/g, "")).filter((w) => w.length >= 2).slice(0, 4);
  if (words.length < 2) {
    return { ok: false, error: "Type the 12-digit national ID, the hospital file number, or the patient's first and family name" };
  }
  const where = words.map((_, i) => `(u.first_name || ' ' || u.last_name) ILIKE '%' || $${i + 2} || '%'`).join(" AND ");
  return { ok: true, kind: "name", matches: await deskIdentities(facilityId, where, words, (r) => !!r.mrn) };
}

/** One patient's desk identity by id (after the clerk picks them from a search). */
export async function deskIdentityById(facilityId: string, patientId: string) {
  const rows = await deskIdentities(facilityId, "u.id = $2", [patientId], (r) => !!r.mrn, 1);
  return rows[0] ?? null;
}

/**
 * How a patient's name appears on a waiting-room screen: first name and last initial
 * ("Sara A."), or initials with stars ("S*** A***") when the patient asked to hide it.
 */
export function screenName(first: string, last: string, hide: boolean): string {
  if (hide) return `${(first[0] ?? "").toUpperCase()}*** ${(last[0] ?? "").toUpperCase()}***`;
  return `${first} ${(last[0] ?? "").toUpperCase()}.`;
}

/** Patients waiting today at a facility, for the waiting-room screen (no record data, names masked as chosen). */
export async function waitingRoomQueue(facilityId: string) {
  const r = await query<{ id: string; queue_number: number | null; first_name: string; last_name: string; hide_name_on_screens: boolean;
    specialization: string; encounter_type: string; triage_level: string | null; checked_in_at: string }>(
    `SELECT a.id, a.queue_number, p.first_name, p.last_name, p.hide_name_on_screens, d.specialization,
            COALESCE(a.encounter_type, 'outpatient') AS encounter_type, a.triage_level, a.checked_in_at
     FROM appointments a JOIN users p ON p.id = a.patient_id JOIN doctors d ON d.id = a.doctor_id
     WHERE a.facility_id = $1 AND a.checked_in_at::date = CURRENT_DATE AND a.status IN ('pending','confirmed')
     ORDER BY a.queue_number NULLS LAST, a.checked_in_at
     LIMIT 60`,
    [facilityId]
  );
  return r.rows.map((x) => ({
    id: x.id, ticket: x.queue_number, name: screenName(x.first_name, x.last_name, x.hide_name_on_screens),
    clinic: x.specialization, emergency: x.encounter_type === "emergency", triage: x.triage_level, since: x.checked_in_at,
  }));
}
