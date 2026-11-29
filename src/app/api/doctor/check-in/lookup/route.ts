import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getDoctorProfile, doctorCanAccessPatient } from "@/lib/doctor";
import { logAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { ok, fail, parseBody } from "@/lib/api";
import { checkInLookupSchema } from "@/lib/validation-doctor";
import { maskPhone, formatNationalId, todaysBookingsAt } from "@/lib/check-in";

/**
 * Front desk: find a patient by national ID.
 *
 * Returns IDENTITY ONLY (name, sex, date of birth, district, masked phone) so
 * staff can match the person in front of them against their card. The clinical
 * record is not returned here — it opens only after a check-in creates a visit
 * at this facility (see POST /api/doctor/check-in). Lookups are rate-limited
 * and every one is audit-logged, found or not.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Providers only", 403);

    const profile = await getDoctorProfile(session.user.id);
    if (!profile?.facilityId) return fail("You are not assigned to a facility, so you can't check patients in", 403);

    const limit = rateLimit(`checkin-lookup:${session.user.id}`, 30, 10 * 60 * 1000);
    if (!limit.ok) return fail(`Too many lookups. Try again in ${Math.ceil(limit.retryAfterSec / 60)} min.`, 429);

    const [body, err] = await parseBody(req, checkInLookupSchema);
    if (err) return err;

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
      [body.nationalId]
    );
    const p = r.rows[0];

    await logAudit(session.user.id, "LOOKUP_NATIONAL_ID", "users", p?.id ?? null, req, {
      found: !!p, facilityId: profile.facilityId, idLast4: body.nationalId.slice(-4),
    });
    if (!p) return fail("No patient is registered with this national ID", 404);

    const [bookings, hasAccess] = await Promise.all([
      todaysBookingsAt(p.id, profile.facilityId),
      doctorCanAccessPatient(session.user.id, p.id),
    ]);

    return ok({
      facility: { id: profile.facilityId, name: profile.facilityName },
      patient: {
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
      },
      hasAccess,
      bookings: bookings.map((b) => ({
        id: b.id, scheduledAt: b.scheduled_at, status: b.status, reason: b.reason, checkedInAt: b.checked_in_at,
        doctor: `Dr. ${b.doctor_first_name} ${b.doctor_last_name}`, specialization: b.specialization,
      })),
    });
  } catch (err) {
    console.error("Check-in lookup error:", err);
    return fail("Server error", 500);
  }
}
