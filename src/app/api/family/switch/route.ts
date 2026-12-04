import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { PROFILE_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { requireGuardian } from "@/lib/family";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.object({ childId: z.string().uuid().nullable() });

/** Switch the patient portal to a child's record (childId) or back to my own (null). */
export async function POST(req: NextRequest) {
  try {
    const [g, deny] = await requireGuardian();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;

    if (!body.childId || body.childId === g.guardianId) {
      const res = ok({ actingChildId: null });
      res.cookies.delete(PROFILE_COOKIE);
      return res;
    }
    const link = await query<{ first_name: string }>(
      `SELECT c.first_name FROM guardian_links gl JOIN users c ON c.id = gl.child_id
       WHERE gl.guardian_id = $1 AND gl.child_id = $2 AND gl.status = 'active' AND c.date_of_birth > CURRENT_DATE - INTERVAL '18 years'`,
      [g.guardianId, body.childId]
    );
    if (!link.rows[0]) return fail("You don't have a verified link to this child", 403);
    await logAudit(g.guardianId, "GUARDIAN_VIEW", "patients", body.childId, req, { patientId: body.childId });
    const res = ok({ actingChildId: body.childId, firstName: link.rows[0].first_name });
    res.cookies.set(PROFILE_COOKIE, body.childId, { ...sessionCookieOptions(false), maxAge: 60 * 60 * 12 });
    return res;
  } catch (e) {
    console.error("Family switch error:", e);
    return fail("Server error", 500);
  }
}
