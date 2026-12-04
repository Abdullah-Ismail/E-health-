import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requirePatient } from "@/lib/patient-guard";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

export async function DELETE(req: NextRequest, { params }: { params: { doctorId: string } }) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.doctorId)) return fail("Doctor not found", 404);
    await query("DELETE FROM record_blocks WHERE patient_id = $1 AND doctor_id = $2", [session.user.id, params.doctorId]);
    await logAudit(session.user.id, "UNBLOCK_DOCTOR", "doctors", params.doctorId, req);
    return ok({ blocked: false });
  } catch (err) {
    console.error("Unblock doctor error:", err);
    return fail("Server error", 500);
  }
}
