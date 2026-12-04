import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requireFacilityStaff } from "@/lib/facility";
import { createNotification } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.object({
  action: z.enum(["verify", "reject"]),
  documentsChecked: z.boolean().optional(),
  note: z.string().trim().max(500).optional(),
});

/** The desk confirms (after checking the family documents) or declines a family link. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Not found", 404);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    if (body.action === "verify" && !body.documentsChecked) {
      return fail("Confirm that you checked the parent's and the child's national cards (or the court guardianship order)", 400, { documentsChecked: "Required" });
    }
    const r = await query<{ guardian_id: string; child_id: string; child_first: string }>(
      `UPDATE guardian_links g SET status = $2, verified_at = NOW(), verified_by = $3, verified_facility_id = $4, note = $5
       FROM users c WHERE g.id = $1 AND g.status = 'pending' AND c.id = g.child_id
       RETURNING g.guardian_id, g.child_id, c.first_name AS child_first`,
      [params.id, body.action === "verify" ? "active" : "rejected", session.user.id, staff.facilityId, body.note || null]
    );
    if (!r.rows[0]) return fail("This request is no longer pending", 409);
    const { guardian_id, child_id, child_first } = r.rows[0];
    await logAudit(session.user.id, body.action === "verify" ? "VERIFY_GUARDIAN_LINK" : "REJECT_GUARDIAN_LINK", "guardian_links", params.id, req,
      { facilityId: staff.facilityId, patientId: child_id });
    await createNotification(guardian_id, "system",
      body.action === "verify" ? `You can now see ${child_first}'s record` : `Family link for ${child_first} was not confirmed`,
      body.action === "verify"
        ? `${staff.facilityName} confirmed you as ${child_first}'s parent or guardian. Open Family in the menu to switch to their record.`
        : `${staff.facilityName} could not confirm the link${body.note ? `: ${body.note}` : ""}. You can ask again with the right documents.`,
      { guardianLinkId: params.id });
    return ok({ status: body.action === "verify" ? "active" : "rejected" });
  } catch (e) {
    console.error("Hospital family link PATCH error:", e);
    return fail("Server error", 500);
  }
}
