import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { doctorAccessDecision, getDoctorProfile } from "@/lib/doctor";
import { grantEmergencyAccess, EMERGENCY_HOURS } from "@/lib/consent";
import { emergencyAccessSchema } from "@/lib/validation-doctor";
import { ok, fail, parseBody } from "@/lib/api";

/**
 * Break-glass: open a record the patient has restricted (or blocked this
 * doctor from), for EMERGENCY_HOURS. Needs a reason; the patient is told.
 * A doctor with no care relationship must check the patient in first.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Patient not found", 404);

    const [body, err] = await parseBody(req, emergencyAccessSchema);
    if (err) return err;

    const access = await doctorAccessDecision(session.user.id, params.id);
    if (access.allowed) return ok({ alreadyOpen: true });
    if (access.reason === "no_relationship") {
      return fail("Check the patient in at your facility first. Emergency access is for records the patient has restricted.", 403);
    }
    const profile = await getDoctorProfile(session.user.id);
    const res = await grantEmergencyAccess({
      userId: session.user.id, patientId: params.id,
      facilityId: profile?.facilityId ?? null, facilityName: profile?.facilityName ?? null,
      actorName: `Dr. ${session.user.firstName} ${session.user.lastName}`, reason: body.reason, req,
    });
    return ok(res, { message: `Emergency access open for ${EMERGENCY_HOURS} hours. The patient has been told.` });
  } catch (err) {
    console.error("Emergency access error:", err);
    return fail("Server error", 500);
  }
}
