import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireFacilityStaff } from "@/lib/facility";
import { ok, fail } from "@/lib/api";
import { logAudit } from "@/lib/audit";

/** Revoke a key. Records it sent stay in patients' records. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Not found", 404);
    const r = await query(
      "UPDATE fhir_clients SET revoked_at = NOW() WHERE id = $1 AND facility_id = $2 AND revoked_at IS NULL RETURNING id",
      [params.id, staff.facilityId]
    );
    if (!r.rows[0]) return fail("Not found", 404);
    await logAudit(session.user.id, "REVOKE_FHIR_KEY", "fhir_clients", params.id, req, { facilityId: staff.facilityId });
    return ok({ revoked: true });
  } catch (e) {
    console.error("FHIR clients DELETE error:", e);
    return fail("Server error", 500);
  }
}
