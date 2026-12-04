import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    // Auto-expire anything past its validity date
    await query(
      `UPDATE prescriptions SET status = 'expired'
       WHERE patient_id = $1 AND status = 'active' AND valid_until < CURRENT_DATE`,
      [session.user.id]
    );

    const result = await query(
      `SELECT p.*, u.first_name AS doctor_first_name, u.last_name AS doctor_last_name,
              COALESCE(json_agg(json_build_object(
                'id', pm.id, 'name', pm.name, 'dosage', pm.dosage, 'frequency', pm.frequency,
                'duration', pm.duration, 'quantity', pm.quantity, 'instructions', pm.instructions, 'atc_code', pm.atc_code
              ) ORDER BY pm.name) FILTER (WHERE pm.id IS NOT NULL), '[]') AS medications
       FROM prescriptions p
       LEFT JOIN users u ON p.doctor_id = u.id
       LEFT JOIN prescription_medications pm ON pm.prescription_id = p.id
       WHERE p.patient_id = $1
       GROUP BY p.id, u.first_name, u.last_name
       ORDER BY p.issued_at DESC`,
      [session.user.id]
    );

    await logAudit(session.user.id, "VIEW_PRESCRIPTIONS", "prescriptions", null, req);
    return ok(result.rows);
  } catch (err) {
    console.error("Prescriptions GET error:", err);
    return fail("Server error", 500);
  }
}
