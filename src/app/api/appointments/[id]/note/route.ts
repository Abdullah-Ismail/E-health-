import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requirePatient } from "@/lib/patient-guard";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.object({ note: z.string().max(2000) });

/** My notes for a visit (e-Nabız "Ziyaret notları"): questions to ask, symptoms to mention. The doctor sees them. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Not found", 404);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const r = await query("UPDATE appointments SET patient_note = $1 WHERE id = $2 AND patient_id = $3 RETURNING id", [body.note.trim() || null, params.id, session.user.id]);
    if (!r.rows.length) return fail("Not found", 404);
    await logAudit(session.actingAs?.guardianId ?? session.user.id, "UPDATE_VISIT_NOTE", "appointments", params.id, req, { patientId: session.user.id });
    return ok({ note: body.note.trim() || null }, { message: "Saved" });
  } catch (e) {
    console.error("Visit note error:", e);
    return fail("Server error", 500);
  }
}
