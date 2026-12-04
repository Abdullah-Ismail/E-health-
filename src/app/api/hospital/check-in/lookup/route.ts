import { NextRequest } from "next/server";
import { requireFacilityStaff, facilityCanAccessPatient } from "@/lib/facility";
import { logAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { ok, fail, parseBody } from "@/lib/api";
import { checkInLookupSchema } from "@/lib/validation-doctor";
import { lookupPatientIdentity, todaysBookingsAt, bookingsForDisplay } from "@/lib/check-in";

/**
 * Hospital front desk: find a patient by national ID. Identity only, like the
 * doctor desk; the record opens after check-in. Rate-limited and audited.
 */
export async function POST(req: NextRequest) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;

    const limit = rateLimit(`checkin-lookup:${session.user.id}`, 60, 10 * 60 * 1000);
    if (!limit.ok) return fail(`Too many lookups. Try again in ${Math.ceil(limit.retryAfterSec / 60)} min.`, 429);

    const [body, err] = await parseBody(req, checkInLookupSchema);
    if (err) return err;

    const patient = await lookupPatientIdentity(body.nationalId);
    await logAudit(session.user.id, "LOOKUP_NATIONAL_ID", "users", patient?.id ?? null, req, {
      found: !!patient, facilityId: staff.facilityId, idLast4: body.nationalId.slice(-4), as: "facility",
    });
    if (!patient) return fail("No patient is registered with this national ID", 404);

    const [bookings, hasAccess] = await Promise.all([
      todaysBookingsAt(patient.id, staff.facilityId),
      facilityCanAccessPatient(staff.facilityId, patient.id),
    ]);
    return ok({ facility: { id: staff.facilityId, name: staff.facilityName }, patient, hasAccess, bookings: bookingsForDisplay(bookings) });
  } catch (err) {
    console.error("Hospital lookup error:", err);
    return fail("Server error", 500);
  }
}
