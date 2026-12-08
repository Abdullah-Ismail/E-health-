import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireFacilityStaff } from "@/lib/facility";
import { ok, fail } from "@/lib/api";

/** Report applications made to this facility, open ones first. */
export async function GET(req: NextRequest) {
  try {
    const [, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;
    const status = req.nextUrl.searchParams.get("status");
    const r = await query(
      `SELECT r.id, r.report_type, r.reason, r.status, r.scheduled_at, r.staff_note, r.created_at, r.patient_id,
              u.first_name || ' ' || u.last_name AS patient_name, u.national_id, EXTRACT(YEAR FROM age(u.date_of_birth))::int AS age
       FROM report_requests r JOIN users u ON u.id = r.patient_id
       WHERE r.facility_id = $1 AND ($2::text IS NULL OR r.status = $2)
       ORDER BY (r.status IN ('requested','scheduled')) DESC, r.created_at DESC LIMIT 100`,
      [staff.facilityId, status || null]);
    return ok(r.rows);
  } catch (e) {
    console.error("Hospital report requests error:", e);
    return fail("Server error", 500);
  }
}
