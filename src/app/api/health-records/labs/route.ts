import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query(
      `SELECT * FROM lab_results
       WHERE patient_id = $1
       ORDER BY tested_at DESC`,
      [session.user.id]
    );

    await logAudit(session.user.id, "VIEW_LAB_RESULTS", "lab_results", null, req);
    return ok(result.rows);
  } catch (err) {
    console.error("Labs GET error:", err);
    return fail("Server error", 500);
  }
}
