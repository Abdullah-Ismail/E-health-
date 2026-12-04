import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requireGuardian, RELATIONSHIPS } from "@/lib/family";
import { rateLimit } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.object({
  nationalId: z.string().trim().regex(/^\d{12}$/, "The child's 12-digit national ID"),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth"),
  relationship: z.enum(RELATIONSHIPS),
});

/**
 * Ask to link a child. The national ID and date of birth must both match a
 * registered child under 18. The link is pending until a registration desk
 * checks the family documents.
 */
export async function POST(req: NextRequest) {
  try {
    const [g, deny] = await requireGuardian();
    if (deny) return deny;
    const limit = rateLimit(`family-link:${g.guardianId}`, 10, 60 * 60 * 1000);
    if (!limit.ok) return fail("Too many tries. Try again later.", 429);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;

    const c = await query<{ id: string; adult: boolean }>(
      `SELECT id, (date_of_birth <= CURRENT_DATE - INTERVAL '18 years') AS adult
       FROM users WHERE national_id = $1 AND date_of_birth = $2 AND role = 'patient'`,
      [body.nationalId, body.dateOfBirth]
    );
    // Same answer for "no such ID" and "wrong date of birth", so IDs can't be probed
    if (!c.rows[0]) return fail("No child is registered with this national ID and date of birth", 404);
    if (c.rows[0].adult) return fail("This person is 18 or older. Adults manage their own record.", 400);
    if (c.rows[0].id === g.guardianId) return fail("That is your own national ID", 400);

    const ins = await query<{ id: string; status: string }>(
      `INSERT INTO guardian_links (guardian_id, child_id, relationship) VALUES ($1, $2, $3)
       ON CONFLICT (guardian_id, child_id) DO UPDATE SET status = CASE WHEN guardian_links.status = 'active' THEN 'active' ELSE 'pending' END,
         relationship = EXCLUDED.relationship, requested_at = CASE WHEN guardian_links.status = 'active' THEN guardian_links.requested_at ELSE NOW() END
       RETURNING id, status`,
      [g.guardianId, c.rows[0].id, body.relationship]
    );
    await logAudit(g.guardianId, "REQUEST_GUARDIAN_LINK", "guardian_links", ins.rows[0].id, req, { patientId: c.rows[0].id, relationship: body.relationship });
    return ok(ins.rows[0], {
      status: 201,
      message: ins.rows[0].status === "active" ? "Already linked" : "Request sent. Bring your national card and the child's card to any hospital or health centre registration desk to confirm it.",
    });
  } catch (e) {
    console.error("Family link POST error:", e);
    return fail("Server error", 500);
  }
}
