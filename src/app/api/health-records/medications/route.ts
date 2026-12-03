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
               WHERE r.medication_id = m.id AND r.status = 'pending') AS pending_refills,
              lr.status AS last_refill_status, lr.requested_at AS last_refill_requested_at,
              lr.decided_at AS last_refill_decided_at, lr.decision_note AS last_refill_note,
              ld.first_name AS last_refill_doctor_first_name, ld.last_name AS last_refill_doctor_last_name
       FROM medications m
       LEFT JOIN LATERAL (
         SELECT r.status, r.requested_at, r.decided_at, r.decision_note, r.decided_by
         FROM refill_requests r WHERE r.medication_id = m.id
         ORDER BY r.requested_at DESC LIMIT 1
       ) lr ON TRUE
       LEFT JOIN users ld ON ld.id = lr.decided_by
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
