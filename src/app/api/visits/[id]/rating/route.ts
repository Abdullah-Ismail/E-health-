import { NextRequest } from "next/server";
import { z } from "zod";
import { requirePatient } from "@/lib/patient-guard";
import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.object({ stars: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional().nullable().transform((v) => v || null) });

/** PUT: rate a finished visit 1-5 stars (once per visit; can be changed for 30 days). */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Visit not found", 404);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const v = await query<{ facility_id: string | null; recent: boolean }>(
      `SELECT COALESCE(a.facility_id, d.facility_id) AS facility_id, a.scheduled_at > NOW() - INTERVAL '30 days' AS recent
       FROM appointments a JOIN doctors d ON d.id = a.doctor_id WHERE a.id = $1 AND a.patient_id = $2 AND a.status = 'completed'`,
      [params.id, session.user.id]);
    if (!v.rows[0]) return fail("Only finished visits can be rated", 404);
    const existing = await query("SELECT 1 FROM visit_ratings WHERE appointment_id = $1", [params.id]);
    if (existing.rows[0] && !v.rows[0].recent) return fail("Ratings can be changed for 30 days after the visit", 409);
    await query(
      `INSERT INTO visit_ratings (appointment_id, patient_id, facility_id, stars, comment) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (appointment_id) DO UPDATE SET stars = EXCLUDED.stars, comment = EXCLUDED.comment, created_at = NOW()`,
      [params.id, session.user.id, v.rows[0].facility_id, body.stars, body.comment]);
    await logAudit(session.actingAs?.guardianId ?? session.user.id, "VISIT_RATED", "appointments", params.id, req, { patientId: session.user.id, stars: body.stars });
    return ok({ stars: body.stars, comment: body.comment }, { message: "Thank you for rating your visit" });
  } catch (e) {
    console.error("Visit rating error:", e);
    return fail("Server error", 500);
  }
}
