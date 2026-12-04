import { NextRequest } from "next/server";
import { requireFacilityStaff, facilityAccessDecision } from "@/lib/facility";
import { grantEmergencyAccess, EMERGENCY_HOURS } from "@/lib/consent";
import { emergencyAccessSchema } from "@/lib/validation-doctor";
import { ok, fail, parseBody } from "@/lib/api";

/** Break-glass for a hospital with an emergency room (see the doctor route). */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Patient not found", 404);
    if (!staff.emergencyRoom) return fail("Only facilities with an emergency room can use emergency access", 403);

    const [body, err] = await parseBody(req, emergencyAccessSchema);
    if (err) return err;

    const access = await facilityAccessDecision(staff.facilityId, session.user.id, params.id);
    if (access.allowed) return ok({ alreadyOpen: true });
    if (access.reason === "no_relationship") return fail("Check the patient in first.", 403);

    const res = await grantEmergencyAccess({
      userId: session.user.id, patientId: params.id, facilityId: staff.facilityId, facilityName: staff.facilityName,
      actorName: `${session.user.firstName} ${session.user.lastName}${staff.jobTitle ? ` (${staff.jobTitle})` : ""}`,
      reason: body.reason, req,
    });
    return ok(res, { message: `Emergency access open for ${EMERGENCY_HOURS} hours. The patient has been told.` });
  } catch (err) {
    console.error("Hospital emergency access error:", err);
    return fail("Server error", 500);
  }
}
