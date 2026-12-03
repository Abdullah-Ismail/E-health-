import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";
import { REFILL_QUEUE_CONDITION } from "@/lib/refills";

/**
 * GET /api/doctor/refills?status=pending|decided|all  (default: pending)
 * The logged-in doctor's refill queue, oldest pending first.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);

    const status = req.nextUrl.searchParams.get("status") || "pending";
    if (!["pending", "decided", "all"].includes(status)) return fail("Invalid status filter", 400);

    let statusWhere = "";
    if (status === "pending") statusWhere = "AND r.status = 'pending'";
    if (status === "decided") statusWhere = "AND r.status <> 'pending'";

    const result = await query(
      `SELECT r.id, r.status, r.requested_at, r.decided_at, r.decision_note, r.extended_days,
              r.medication_id, r.patient_id,
              m.name AS medication_name, m.dosage, m.frequency, m.start_date, m.end_date,
              m.status AS medication_status,
              pu.first_name AS patient_first_name, pu.last_name AS patient_last_name,
              DATE_PART('year', AGE(pu.date_of_birth))::int AS patient_age,
              (SELECT COUNT(*)::int FROM allergies a WHERE a.patient_id = r.patient_id) AS allergy_count,
              du.first_name AS decided_by_first_name, du.last_name AS decided_by_last_name
       FROM refill_requests r
       JOIN medications m ON m.id = r.medication_id
       JOIN users pu ON pu.id = r.patient_id
       LEFT JOIN users du ON du.id = r.decided_by
       WHERE ${REFILL_QUEUE_CONDITION} ${statusWhere}
       ORDER BY ${status === "pending" ? "r.requested_at ASC" : "COALESCE(r.decided_at, r.requested_at) DESC"}
       LIMIT 200`,
      [session.user.id]
    );

    await logAudit(session.user.id, "VIEW_REFILL_QUEUE", "refill_requests", null, req);
    return ok(result.rows);
  } catch (err) {
    console.error("Doctor refills GET error:", err);
    return fail("Server error", 500);
  }
}
