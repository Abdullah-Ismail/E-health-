import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { getDoctorProfile, doctorCanAccessPatient } from "@/lib/doctor";
import { logAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { ok, fail, parseBody } from "@/lib/api";
import { checkInLookupSchema } from "@/lib/validation-doctor";
import { lookupPatientIdentity, todaysBookingsAt, bookingsForDisplay } from "@/lib/check-in";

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

    const patient = await lookupPatientIdentity(body.nationalId);
    await logAudit(session.user.id, "LOOKUP_NATIONAL_ID", "users", patient?.id ?? null, req, {
      found: !!patient, facilityId: profile.facilityId, ...(patient ? { patientId: patient.id } : {}), idLast4: body.nationalId.slice(-4),
    });
    if (!patient) return fail("No patient is registered with this national ID", 404);

    const [bookings, hasAccess] = await Promise.all([
      todaysBookingsAt(patient.id, profile.facilityId),
      doctorCanAccessPatient(session.user.id, patient.id),
    ]);

    return ok({
      facility: { id: profile.facilityId, name: profile.facilityName },
      patient,
      hasAccess,
      bookings: bookingsForDisplay(bookings),
    });
  } catch (err) {
    console.error("Check-in lookup error:", err);
    return fail("Server error", 500);
  }
}
