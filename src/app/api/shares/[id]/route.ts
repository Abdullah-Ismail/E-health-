import { NextRequest } from "next/server";
import { requirePatient } from "@/lib/patient-guard";
import { stopShare, listMyShares } from "@/lib/sharing";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

/** Stop a share now. The link stops working at once. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Not found", 404);
    if (!(await stopShare(session.user.id, params.id))) return fail("Share not found or already stopped", 404);
    await logAudit(session.actingAs?.guardianId ?? session.user.id, "STOP_SHARE", "record_shares", params.id, req, { patientId: session.user.id });
    return ok({ shares: await listMyShares(session.user.id) }, { message: "Share stopped" });
  } catch (e) {
    console.error("Share DELETE error:", e);
    return fail("Server error", 500);
  }
}
