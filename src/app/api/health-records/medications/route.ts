import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const status = req.nextUrl.searchParams.get("status");
    const params: unknown[] = [session.user.id];
    let where = "m.patient_id = $1";
    if (status && ["active", "completed", "stopped"].includes(status)) {
      params.push(status);
      where += " AND m.status = $2";
    }

    const result = await query(
      `SELECT m.*, u.first_name AS doctor_first_name, u.last_name AS doctor_last_name, f.name AS facility_name,
              (SELECT COUNT(*)::int FROM refill_requests r
               WHERE r.medication_id = m.id AND r.status = 'pending') AS pending_refills
       FROM medications m
       LEFT JOIN users u ON m.prescribed_by = u.id
       LEFT JOIN facilities f ON f.id = m.facility_id
       WHERE ${where}
       ORDER BY m.start_date DESC`,
      params
    );

    await logAudit(session.user.id, "VIEW_MEDICATIONS", "medications", null, req);
    return ok(result.rows);
  } catch (err) {
    console.error("Medications GET error:", err);
    return fail("Server error", 500);
  }
}
