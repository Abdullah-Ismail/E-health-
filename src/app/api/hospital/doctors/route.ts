import { NextRequest } from "next/server";
import { randomBytes } from "crypto";
import { query } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { requireFacilityStaff } from "@/lib/facility";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { facilityDoctorCreateSchema } from "@/lib/validation-hospital";

/** Doctors at this facility, with their workload. */
export async function GET() {
  try {
    const [, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    const r = await query(
      `SELECT d.id, d.specialization, d.license_number, d.is_active, d.experience_years, d.rating,
              u.id AS user_id, u.first_name, u.last_name, u.gender, u.email, u.phone,
              COUNT(a.id) FILTER (WHERE a.status != 'cancelled' AND a.scheduled_at::date = CURRENT_DATE)::int AS today,
              COUNT(a.id) FILTER (WHERE a.status != 'cancelled' AND a.scheduled_at <= NOW() AND a.scheduled_at > NOW() - INTERVAL '30 days')::int AS last_30_days,
              COUNT(a.id) FILTER (WHERE a.status IN ('pending','confirmed') AND a.scheduled_at > NOW())::int AS upcoming,
              (SELECT COUNT(*)::int FROM users p WHERE p.family_doctor_id = d.id) AS registered_patients
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN appointments a ON a.doctor_id = d.id
       WHERE d.facility_id = $1
       GROUP BY d.id, u.id
       ORDER BY d.is_active DESC, d.specialization, u.last_name`,
      [staff.facilityId]
    );
    return ok(r.rows);
  } catch (err) {
    console.error("Hospital doctors GET error:", err);
    return fail("Server error", 500);
  }
}

/**
 * Add a doctor to this facility. Creates their login with a one-time
 * temporary password (returned once, never stored in plain text) and a
 * Sunday–Thursday 08:00–14:00 schedule.
 */
export async function POST(req: NextRequest) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;

    const [body, err] = await parseBody(req, facilityDoctorCreateSchema);
    if (err) return err;

    const clash = await query<{ email: string; phone: string; national_id: string }>(
      `SELECT email, phone, national_id FROM users WHERE email = $1 OR phone = $2 OR national_id = $3`,
      [body.email, body.phone, body.nationalId]
    );
    if (clash.rows[0]) {
      const c = clash.rows[0];
      const field = c.email === body.email ? "email" : c.phone === body.phone ? "phone" : "nationalId";
      return fail("An account already uses this " + (field === "nationalId" ? "national ID" : field), 409, { [field]: "Already registered" });
    }
    const lic = await query(`SELECT 1 FROM doctors WHERE license_number = $1`, [body.licenseNumber]);
    if (lic.rows[0]) return fail("This licence number is already registered", 409, { licenseNumber: "Already registered" });

    const tempPassword = randomBytes(6).toString("base64url");
    const u = await query<{ id: string }>(
      `INSERT INTO users (national_id, email, phone, password_hash, first_name, last_name, date_of_birth, gender, role, is_verified)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'doctor',TRUE) RETURNING id`,
      [body.nationalId, body.email, body.phone, await hashPassword(tempPassword), body.firstName, body.lastName, body.dateOfBirth, body.gender]
    );
    const d = await query<{ id: string }>(
      `INSERT INTO doctors (user_id, specialization, license_number, hospital, facility_id, bio, in_person, telemedicine, languages)
       VALUES ($1,$2,$3,$4,$5,$6,TRUE,$7,ARRAY['Arabic','English']) RETURNING id`,
      [u.rows[0].id, body.specialization, body.licenseNumber, staff.facilityName, staff.facilityId,
       `${body.specialization} at ${staff.facilityName}.`, staff.facilityType !== "hospital"]
    );
    await query(
      `INSERT INTO doctor_availability (doctor_id, day_of_week, start_time, end_time, slot_mins)
       SELECT $1, dow, '08:00', '14:00', 30 FROM generate_series(0, 4) AS dow`,
      [d.rows[0].id]
    );

    await logAudit(session.user.id, "ADD_FACILITY_DOCTOR", "doctors", d.rows[0].id, req, { facilityId: staff.facilityId });
    return ok({ id: d.rows[0].id, email: body.email, tempPassword }, { status: 201, message: "Doctor added" });
  } catch (err) {
    console.error("Hospital doctors POST error:", err);
    return fail("Server error", 500);
  }
}
