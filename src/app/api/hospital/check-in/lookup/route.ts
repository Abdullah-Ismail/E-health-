import { NextRequest } from "next/server";
import { requireFacilityStaff, facilityCanAccessPatient } from "@/lib/facility";
import { logAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { ok, fail, parseBody } from "@/lib/api";
import { deskSearchSchema } from "@/lib/validation-hospital";
import { deskSearch, deskIdentityById, todaysBookingsAt, bookingsForDisplay } from "@/lib/check-in";

/**
 * Registration desk search. Body { q } searches by national ID, this
 * hospital's file number (MRN) or name; body { patientId } opens one result.
 *
 * Identity only (name, sex, age, district, masked phone, file number here).
 * After a name search the national ID is masked to its last 4 digits, so the
 * clerk still has to type the ID from the card (or the file number from the
 * hospital card) to check the patient in. Rate-limited; every search audited.
 */
export async function POST(req: NextRequest) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;

    const limit = rateLimit(`checkin-lookup:${session.user.id}`, 60, 10 * 60 * 1000);
    if (!limit.ok) return fail(`Too many searches. Try again in ${Math.ceil(limit.retryAfterSec / 60)} min.`, 429);

    const [body, err] = await parseBody(req, deskSearchSchema);
    if (err) return err;

    if ("patientId" in body) {
      const patient = await deskIdentityById(staff.facilityId, body.patientId);
      if (!patient) return fail("Patient not found", 404);
      const [bookings, hasAccess] = await Promise.all([
        todaysBookingsAt(patient.id, staff.facilityId),
        facilityCanAccessPatient(staff.facilityId, patient.id, session.user.id),
      ]);
      await logAudit(session.user.id, "DESK_OPEN_IDENTITY", "users", patient.id, req, { facilityId: staff.facilityId, patientId: patient.id });
      return ok({ patient, hasAccess, bookings: bookingsForDisplay(bookings) });
    }

    const result = await deskSearch(staff.facilityId, body.q);
    if (!result.ok) return fail(result.error, 400, { q: result.error });

    await logAudit(session.user.id, "DESK_SEARCH", "users", result.matches.length === 1 ? result.matches[0].id : null, req, {
      facilityId: staff.facilityId, kind: result.kind, found: result.matches.length,
      ...(result.matches.length === 1 ? { patientId: result.matches[0].id } : {}),
      // Never store what was typed in full: last 4 of an ID, or the word count of a name
      ...(result.kind === "national_id" ? { idLast4: body.q.replace(/\D/g, "").slice(-4) } : {}),
      ...(result.kind === "name" ? { nameWords: body.q.trim().split(/\s+/).length } : {}),
    });

    // A single exact hit (ID or file number) opens straight away, with today's bookings.
    if (result.kind !== "name" && result.matches.length === 1) {
      const patient = result.matches[0];
      const [bookings, hasAccess] = await Promise.all([
        todaysBookingsAt(patient.id, staff.facilityId),
        facilityCanAccessPatient(staff.facilityId, patient.id, session.user.id),
      ]);
      return ok({ kind: result.kind, matches: result.matches, patient, hasAccess, bookings: bookingsForDisplay(bookings) });
    }
    return ok({ kind: result.kind, matches: result.matches });
  } catch (err) {
    console.error("Hospital desk search error:", err);
    return fail("Server error", 500);
  }
}
