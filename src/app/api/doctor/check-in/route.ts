import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { getDoctorProfile } from "@/lib/doctor";
import { ok, fail, parseBody } from "@/lib/api";
import { checkInCreateSchema } from "@/lib/validation-doctor";
import { checkInPatient, checkInQueue } from "@/lib/check-in";

/** Today's check-ins at the signed-in doctor's facility (front-desk queue). */
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Providers only", 403);
    const profile = await getDoctorProfile(session.user.id);
    if (!profile?.facilityId) return ok({ facility: null, items: [] });

    const items = await checkInQueue(profile.facilityId);
    return ok({ facility: { id: profile.facilityId, name: profile.facilityName }, items });
  } catch (err) {
    console.error("Check-in GET error:", err);
    return fail("Server error", 500);
  }
}

/**
 * Check a patient in at the signed-in doctor's facility. A walk-in is booked
 * under the checking doctor. See checkInPatient in src/lib/check-in.ts.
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

    const result = await checkInPatient({
      nationalId: body.nationalId,
      patientId: body.patientId,
      encounterType: body.encounterType ?? "outpatient",
      reason: body.reason,
      appointmentId: body.appointmentId || undefined,
      facilityId: profile.facilityId,
      facilityName: profile.facilityName || "the facility",
      staffUserId: session.user.id,
      staffName: `Dr. ${session.user.firstName} ${session.user.lastName}`,
      walkInDoctorId: profile.doctorId,
    }, req);
    if (!result.ok) return fail(result.error, 400);

    return ok(
      { visitId: result.visitId, patientId: body.patientId, mode: result.mode },
      { status: result.mode === "walk-in" ? 201 : 200, message: result.mode === "already" ? "Already checked in today" : "Patient checked in" }
    );
  } catch (err) {
    console.error("Check-in POST error:", err);
    return fail("Server error", 500);
  }
}
