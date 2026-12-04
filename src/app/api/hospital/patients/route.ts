import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireFacilityStaff } from "@/lib/facility";
import { ok, fail } from "@/lib/api";

/**
 * Patients known to this facility: anyone with a visit here (past or
 * upcoming). ?search= matches name or national ID. To reach a patient who has
 * never been here, use check-in by national ID.
 */
export async function GET(req: NextRequest) {
  try {
    const [, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;

    const search = new URL(req.url).searchParams.get("search")?.trim().slice(0, 100) || "";
    const params: unknown[] = [staff.facilityId];
    let searchClause = "";
    if (search) {
      const digits = search.replace(/\D/g, "");
      params.push(`%${search}%`, digits || "-", digits && digits.length <= 9 ? Number(digits) : -1);
      searchClause = `AND (u.first_name || ' ' || u.last_name ILIKE $2 OR u.national_id LIKE $3 || '%'
                           OR fp.mrn ILIKE $2 OR substring(fp.mrn from '(\\d+)$')::int = $4)`;
    }

    const r = await query(
      `SELECT u.id, u.first_name, u.last_name, u.gender, u.national_id, u.district, fp.mrn,
              EXTRACT(YEAR FROM AGE(u.date_of_birth))::int AS age,
              MAX(a.scheduled_at) FILTER (WHERE a.scheduled_at <= NOW()) AS last_visit,
              MIN(a.scheduled_at) FILTER (WHERE a.scheduled_at > NOW()) AS next_visit,
              COUNT(a.id) FILTER (WHERE a.scheduled_at <= NOW())::int AS visits_here,
              BOOL_OR(a.encounter_type = 'emergency') AS had_emergency,
              (SELECT COUNT(DISTINCT COALESCE(a2.facility_id, d2.facility_id))::int
               FROM appointments a2 JOIN doctors d2 ON d2.id = a2.doctor_id
               WHERE a2.patient_id = u.id AND COALESCE(a2.facility_id, d2.facility_id) != $1) AS other_facilities,
              (SELECT COUNT(*)::int FROM allergies al WHERE al.patient_id = u.id) AS allergy_count
       FROM appointments a
       JOIN doctors d ON d.id = a.doctor_id
       JOIN users u ON u.id = a.patient_id
       LEFT JOIN facility_patients fp ON fp.facility_id = $1 AND fp.patient_id = u.id
       WHERE COALESCE(a.facility_id, d.facility_id) = $1 AND a.status != 'cancelled' ${searchClause}
       GROUP BY u.id, fp.mrn
       ORDER BY MAX(a.scheduled_at) DESC
       LIMIT 200`,
      params
    );
    return ok(r.rows);
  } catch (err) {
    console.error("Hospital patients error:", err);
    return fail("Server error", 500);
  }
}
