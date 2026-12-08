import { NextRequest } from "next/server";
import { z } from "zod";
import { requirePatient } from "@/lib/patient-guard";
import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";
import { DONATION_KINDS, ORGANS } from "@/lib/public-health";

const schema = z.object({
  kind: z.enum(DONATION_KINDS),
  organs: z.array(z.enum(ORGANS)).default([]),
  family_informed: z.boolean().default(false),
  note: z.string().trim().max(500).optional().nullable().transform((v) => v || null),
  confirm: z.literal(true, { errorMap: () => ({ message: "Please confirm the declaration" }) }),
}).refine((d) => d.kind !== "organ" || d.organs.length > 0, { message: "Choose at least one organ or tissue", path: ["organs"] });

const list = (id: string) => query(
  `SELECT kind, organs, family_informed, note, declared_at, withdrawn_at FROM donation_declarations WHERE patient_id = $1 ORDER BY kind`, [id]).then((r) => r.rows);

/** GET: my donation declarations. PUT: declare (or update). DELETE ?kind=: withdraw. */
export async function GET() {
  const [session, deny] = await requirePatient();
  if (deny) return deny;
  return ok(await list(session.user.id));
}

export async function PUT(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    // A parent cannot declare organ donation for a child: it is a personal decision for adults
    if (session.actingAs) return fail("Only the person themselves can make a donation declaration", 403);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const age = await query<{ age: number }>("SELECT EXTRACT(YEAR FROM age(date_of_birth))::int AS age FROM users WHERE id = $1", [session.user.id]);
    if ((age.rows[0]?.age ?? 0) < 18) return fail("Donation declarations are for adults (18 and over)", 403);
    await query(
      `INSERT INTO donation_declarations (patient_id, kind, organs, family_informed, note) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (patient_id, kind) DO UPDATE SET organs = EXCLUDED.organs, family_informed = EXCLUDED.family_informed, note = EXCLUDED.note,
         declared_at = CASE WHEN donation_declarations.withdrawn_at IS NULL THEN donation_declarations.declared_at ELSE NOW() END, withdrawn_at = NULL`,
      [session.user.id, body.kind, body.kind === "organ" ? body.organs : [], body.family_informed, body.note]);
    await logAudit(session.user.id, "DONATION_DECLARED", "donation_declarations", null, req, { patientId: session.user.id, kind: body.kind });
    return ok(await list(session.user.id), { message: "Declaration saved" });
  } catch (e) {
    console.error("Donation PUT error:", e);
    return fail("Server error", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    if (session.actingAs) return fail("Only the person themselves can change a donation declaration", 403);
    const kind = req.nextUrl.searchParams.get("kind");
    if (!DONATION_KINDS.includes(kind as never)) return fail("Unknown kind", 400);
    await query("UPDATE donation_declarations SET withdrawn_at = NOW() WHERE patient_id = $1 AND kind = $2 AND withdrawn_at IS NULL", [session.user.id, kind]);
    await logAudit(session.user.id, "DONATION_WITHDRAWN", "donation_declarations", null, req, { patientId: session.user.id, kind });
    return ok(await list(session.user.id), { message: "Declaration withdrawn" });
  } catch (e) {
    console.error("Donation DELETE error:", e);
    return fail("Server error", 500);
  }
}
