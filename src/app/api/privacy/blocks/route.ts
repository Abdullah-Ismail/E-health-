import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requirePatient } from "@/lib/patient-guard";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.object({ doctorId: z.string().uuid() });

/** Block a doctor from opening my record (emergency access still works and is reported to me). */
export async function POST(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const d = await query("SELECT 1 FROM users u WHERE u.id = $1 AND u.family_doctor_id = $2", [session.user.id, body.doctorId]);
    if (d.rows[0]) return fail("You can't block your family doctor. Ask your primary health care centre to change your family doctor instead.", 400);
    const exists = await query("SELECT 1 FROM doctors WHERE id = $1", [body.doctorId]);
    if (!exists.rows[0]) return fail("Doctor not found", 404);
    await query("INSERT INTO record_blocks (patient_id, doctor_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [session.user.id, body.doctorId]);
    await logAudit(session.user.id, "BLOCK_DOCTOR", "doctors", body.doctorId, req);
    return ok({ blocked: true });
  } catch (err) {
    console.error("Block doctor error:", err);
    return fail("Server error", 500);
  }
}
