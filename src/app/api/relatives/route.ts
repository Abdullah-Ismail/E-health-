import { NextRequest } from "next/server";
import { z } from "zod";
import { requirePatient } from "@/lib/patient-guard";
import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { ok, fail, parseBody } from "@/lib/api";
import { listRelatives } from "@/lib/relatives";

const schema = z.object({
  nationalId: z.string().trim().regex(/^\d{12}$/, "Enter the 12-digit national ID"),
  relationship: z.string().trim().min(2).max(40),
});

/**
 * Condition updates while in hospital (e-Nabız "Yoğun bakım bilgilendirme"):
 * GET returns who gets updates about me, and the updates about relatives who chose me.
 * POST adds a relative (an eHealth account holder) who will get updates about me.
 */
export async function GET() {
  const [session, deny] = await requirePatient();
  if (deny) return deny;
  return ok(await listRelatives(session.user.id));
}

export async function POST(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const c = await query<{ id: string }>(
      "SELECT id FROM users WHERE national_id = $1 AND role = 'patient' AND account_status = 'active' AND id != $2", [body.nationalId, session.user.id]);
    if (!c.rows[0]) return fail("No eHealth account with that national ID", 404);
    const n = await query<{ n: number }>("SELECT COUNT(*)::int AS n FROM relative_contacts WHERE patient_id = $1", [session.user.id]);
    if (n.rows[0].n >= 5) return fail("You can choose up to 5 relatives", 400);
    const actor = session.actingAs?.guardianId ?? session.user.id;
    const r = await query<{ id: string }>(
      `INSERT INTO relative_contacts (patient_id, contact_user_id, relationship, added_by) VALUES ($1,$2,$3,$4)
       ON CONFLICT (patient_id, contact_user_id) DO UPDATE SET relationship = EXCLUDED.relationship RETURNING id`,
      [session.user.id, c.rows[0].id, body.relationship, actor]);
    await createNotification(c.rows[0].id, "system", "You will get hospital updates",
      `${session.user.firstName} ${session.user.lastName} chose you to get updates on their condition if they are in hospital.`, { relativeContactId: r.rows[0].id });
    await logAudit(actor, "RELATIVE_CONTACT_ADDED", "relative_contacts", r.rows[0].id, req, { patientId: session.user.id });
    return ok(await listRelatives(session.user.id), { status: 201 });
  } catch (e) {
    console.error("Relatives POST error:", e);
    return fail("Server error", 500);
  }
}
