import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query(
      `SELECT p.*, u.first_name AS doctor_first_name, u.last_name AS doctor_last_name,
              d.license_number, d.specialization,
              COALESCE(json_agg(json_build_object(
                'id', pm.id, 'name', pm.name, 'dosage', pm.dosage, 'frequency', pm.frequency,
                'duration', pm.duration, 'quantity', pm.quantity, 'instructions', pm.instructions
              ) ORDER BY pm.name) FILTER (WHERE pm.id IS NOT NULL), '[]') AS medications
       FROM prescriptions p
       LEFT JOIN users u ON p.doctor_id = u.id
       LEFT JOIN doctors d ON d.user_id = u.id
       LEFT JOIN prescription_medications pm ON pm.prescription_id = p.id
       WHERE p.id = $1
       GROUP BY p.id, u.first_name, u.last_name, d.license_number, d.specialization`,
      [params.id]
    );

    const rx = result.rows[0] as { patient_id?: string } | undefined;
    if (!rx) return fail("Prescription not found", 404);
    if (rx.patient_id !== session.user.id) return fail("Forbidden", 403);

    await logAudit(session.user.id, "VIEW_PRESCRIPTION", "prescriptions", params.id, req);
    return ok(rx);
  } catch (err) {
    console.error("Prescription GET error:", err);
    return fail("Server error", 500);
  }
}
