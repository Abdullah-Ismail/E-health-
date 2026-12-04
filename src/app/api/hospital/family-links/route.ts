import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireFacilityStaff } from "@/lib/facility";
import { ok, fail } from "@/lib/api";

/**
 * Family link requests for the registration desk. Pending requests can be
 * searched by the parent's or child's national ID (the desk asks for the
 * cards), or listed. ?q=<national id>&status=pending|verified
 */
export async function GET(req: NextRequest) {
  try {
    const [, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    const q = (req.nextUrl.searchParams.get("q") || "").replace(/\D/g, "");
    const status = req.nextUrl.searchParams.get("status") === "verified" ? "verified" : "pending";
    const params: unknown[] = [];
    let where = status === "pending" ? "g.status = 'pending'" : "g.status = 'active' AND g.verified_facility_id = $1";
    if (status === "verified") params.push(staff.facilityId);
    if (q) { params.push(q); where += ` AND (p.national_id = $${params.length} OR c.national_id = $${params.length})`; }
    const r = await query(
      `SELECT g.id, g.relationship, g.status, g.requested_at, g.verified_at,
              p.first_name || ' ' || p.last_name AS guardian_name, p.national_id AS guardian_national_id, p.gender AS guardian_gender,
              c.first_name || ' ' || c.last_name AS child_name, c.national_id AS child_national_id, c.date_of_birth AS child_dob,
              EXTRACT(YEAR FROM AGE(c.date_of_birth))::int AS child_age,
              (SELECT string_agg(o.first_name || ' ' || o.last_name || ' (' || o2.relationship || ')', ', ')
               FROM guardian_links o2 JOIN users o ON o.id = o2.guardian_id
               WHERE o2.child_id = g.child_id AND o2.status = 'active' AND o2.id != g.id) AS other_guardians
       FROM guardian_links g JOIN users p ON p.id = g.guardian_id JOIN users c ON c.id = g.child_id
       WHERE ${where}
       ORDER BY g.requested_at DESC LIMIT 100`,
      params
    );
    return ok(r.rows);
  } catch (e) {
    console.error("Hospital family links GET error:", e);
    return fail("Server error", 500);
  }
}
