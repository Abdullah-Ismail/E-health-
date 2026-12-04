import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireGuardian } from "@/lib/family";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

/** Cancel a pending request or remove a link to a child. */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [g, deny] = await requireGuardian();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Not found", 404);
    const r = await query<{ child_id: string }>(
      `UPDATE guardian_links SET status = 'revoked' WHERE id = $1 AND guardian_id = $2 AND status IN ('pending','active','rejected') RETURNING child_id`,
      [params.id, g.guardianId]
    );
    if (!r.rows[0]) return fail("Not found", 404);
    await logAudit(g.guardianId, "REMOVE_GUARDIAN_LINK", "guardian_links", params.id, req, { patientId: r.rows[0].child_id });
    const res = ok({ removed: true });
    if (g.actingChildId === r.rows[0].child_id) res.cookies.delete("ehealth_profile");
    return res;
  } catch (e) {
    console.error("Family link DELETE error:", e);
    return fail("Server error", 500);
  }
}
