import { NextRequest } from "next/server";
import { z } from "zod";
import { requirePatient } from "@/lib/patient-guard";
import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { newReference } from "@/lib/public-health";

const schema = z.object({
  sideEffectId: z.string().uuid(),
  outcome: z.enum(["recovered", "recovering", "not_recovered", "unknown"]).default("unknown"),
  serious: z.boolean().default(false),
  details: z.string().trim().max(2000).optional().nullable().transform((v) => v || null),
});

/** Reports of suspected drug side effects sent to the national pharmacovigilance centre (from the side-effect diary). */
export async function GET() {
  const [session, deny] = await requirePatient();
  if (deny) return deny;
  const r = await query(
    `SELECT id, reference, side_effect_id, medicine, reaction, severity, serious, started_on, outcome, status, created_at
     FROM adr_reports WHERE patient_id = $1 ORDER BY created_at DESC`, [session.user.id]);
  return ok(r.rows);
}

export async function POST(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const se = await query<{ medicine: string; effect: string; severity: string; started_on: string; note: string | null }>(
      "SELECT medicine, effect, severity, started_on::text, note FROM medication_side_effects WHERE id = $1 AND patient_id = $2", [body.sideEffectId, session.user.id]);
    const s = se.rows[0];
    if (!s) return fail("Side effect not found", 404);
    const dup = await query("SELECT reference FROM adr_reports WHERE side_effect_id = $1", [body.sideEffectId]);
    if (dup.rows[0]) return fail(`Already reported (${dup.rows[0].reference})`, 409);
    const actor = session.actingAs?.guardianId ?? session.user.id;
    const r = await query<{ id: string; reference: string }>(
      `INSERT INTO adr_reports (reference, patient_id, reporter_id, side_effect_id, medicine, reaction, severity, serious, started_on, outcome, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id, reference`,
      [newReference("ADR"), session.user.id, actor, body.sideEffectId, s.medicine, s.effect, s.severity, body.serious, s.started_on, body.outcome,
       [s.note, body.details].filter(Boolean).join("\n\n") || null]);
    await logAudit(actor, "ADR_REPORTED", "adr_reports", r.rows[0].id, req, { patientId: session.user.id });
    return ok(r.rows[0], { status: 201, message: "Report sent to the Ministry of Health" });
  } catch (e) {
    console.error("ADR report error:", e);
    return fail("Server error", 500);
  }
}
