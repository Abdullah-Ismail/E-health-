import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";
import { isSectionLocked, LOCKED_ERROR } from "@/lib/section-lock";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (await isSectionLocked(session, "diseases")) return fail(LOCKED_ERROR, 423);

    const status = req.nextUrl.searchParams.get("status");
    const params: unknown[] = [session.user.id];
    let where = "d.patient_id = $1";
    if (status && ["active", "chronic", "resolved"].includes(status)) {
      params.push(status);
      where += ` AND d.status = $2`;
    }

    const result = await query(
      `SELECT d.*, u.first_name AS doctor_first_name, u.last_name AS doctor_last_name, f.name AS facility_name
       FROM diagnoses d
       LEFT JOIN users u ON d.doctor_id = u.id
       LEFT JOIN facilities f ON f.id = d.facility_id
       WHERE ${where}
       ORDER BY d.diagnosed_at DESC`,
      params
    );

    await logAudit(session.user.id, "VIEW_DIAGNOSES", "diagnoses", null, req);
    return ok(result.rows);
  } catch (err) {
    console.error("Diagnoses GET error:", err);
    return fail("Server error", 500);
  }
}
