import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireFacilityStaff } from "@/lib/facility";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { facilityDoctorUpdateSchema } from "@/lib/validation-hospital";

/**
 * Activate or deactivate one of this facility's doctors. An inactive doctor
 * can't sign in to the provider portal or be booked; their records stay.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Doctor not found", 404);

    const [body, err] = await parseBody(req, facilityDoctorUpdateSchema);
    if (err) return err;

    const r = await query(`UPDATE doctors SET is_active = $3 WHERE id = $1 AND facility_id = $2 RETURNING id`, [params.id, staff.facilityId, body.isActive]);
    if (!r.rows[0]) return fail("Doctor not found at your facility", 404);

    await logAudit(session.user.id, body.isActive ? "ACTIVATE_DOCTOR" : "DEACTIVATE_DOCTOR", "doctors", params.id, req, { facilityId: staff.facilityId });
    return ok({ id: params.id, isActive: body.isActive });
  } catch (err) {
    console.error("Hospital doctor PATCH error:", err);
    return fail("Server error", 500);
  }
}
