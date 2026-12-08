import { NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { newReference } from "@/lib/public-health";
import { rateLimit } from "@/lib/rate-limit";

const schema = z.object({
  kind: z.enum(["complaint", "suggestion", "thanks"]),
  facilityId: z.string().uuid().optional().nullable(),
  subject: z.string().trim().min(3, "Add a short subject").max(160),
  body: z.string().trim().min(10, "Tell us a little more").max(4000),
});

/** Complaints, suggestions and thanks to the Ministry of Health (e-Nabız "Görüş ve öneri"). */
export async function GET() {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);
  const r = await query(
    `SELECT m.id, m.reference, m.kind, m.subject, m.body, m.status, m.answer, m.created_at, f.name AS facility_name
     FROM ministry_feedback m LEFT JOIN facilities f ON f.id = m.facility_id WHERE m.user_id = $1 ORDER BY m.created_at DESC`,
    [session.actingAs?.guardianId ?? session.user.id]);
  return ok(r.rows);
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    const who = session.actingAs?.guardianId ?? session.user.id;
    if (!rateLimit(`feedback:${who}`, 5, 3600_000).ok) return fail("You have sent several messages in the last hour. Please try again later.", 429);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const r = await query<{ id: string; reference: string }>(
      `INSERT INTO ministry_feedback (reference, user_id, kind, facility_id, subject, body) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, reference`,
      [newReference("MOH"), who, body.kind, body.facilityId ?? null, body.subject, body.body]);
    await logAudit(who, "FEEDBACK_SENT", "ministry_feedback", r.rows[0].id, req, { kind: body.kind });
    return ok(r.rows[0], { status: 201, message: "Sent to the Ministry of Health" });
  } catch (e) {
    console.error("Feedback error:", e);
    return fail("Server error", 500);
  }
}
