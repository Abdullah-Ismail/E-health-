import { NextRequest } from "next/server";
import { requirePatient } from "@/lib/patient-guard";
import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";
import { listRequests } from "@/lib/public-health";

/** DELETE: the patient cancels an application that is not finished yet. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Not found", 404);
    const r = await query(
      "UPDATE report_requests SET status = 'cancelled', updated_at = NOW() WHERE id = $1 AND patient_id = $2 AND status IN ('requested','scheduled') RETURNING id",
      [params.id, session.user.id]);
    if (!r.rows[0]) return fail("Not found or already finished", 404);
    await logAudit(session.actingAs?.guardianId ?? session.user.id, "REPORT_REQUEST_CANCELLED", "report_requests", params.id, req, { patientId: session.user.id });
    return ok(await listRequests(session.user.id));
  } catch (e) {
    console.error("Report request cancel error:", e);
    return fail("Server error", 500);
  }
}
