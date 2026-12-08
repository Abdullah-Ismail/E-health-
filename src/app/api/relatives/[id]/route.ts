import { NextRequest } from "next/server";
import { requirePatient } from "@/lib/patient-guard";
import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";
import { listRelatives } from "@/lib/relatives";

/** DELETE: stop updates to a relative (the patient), or stop receiving them (the relative). */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Not found", 404);
    const r = await query<{ patient_id: string }>(
      "DELETE FROM relative_contacts WHERE id = $1 AND (patient_id = $2 OR contact_user_id = $2) RETURNING patient_id", [params.id, session.user.id]);
    if (!r.rows[0]) return fail("Not found", 404);
    await logAudit(session.actingAs?.guardianId ?? session.user.id, "RELATIVE_CONTACT_REMOVED", "relative_contacts", params.id, req, { patientId: r.rows[0].patient_id });
    return ok(await listRelatives(session.user.id));
  } catch (e) {
    console.error("Relatives DELETE error:", e);
    return fail("Server error", 500);
  }
}
