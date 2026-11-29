import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

/**
 * Aggregate view of the town's health network: facilities, activity and how
 * patients move between them. Aggregates only — no patient-level data.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor" && session.user.role !== "admin") return fail("Providers only", 403);

    const [facilities, totals, flows, districts] = await Promise.all([
      query(
        `SELECT f.id, f.code, f.name, f.name_ar, f.type, f.ownership, f.district, f.city, f.governorate,
                f.phone, f.latitude, f.longitude, f.beds, f.emergency_room,
                (SELECT COUNT(*)::int FROM doctors d WHERE d.facility_id = f.id AND d.is_active) AS doctor_count,
                (SELECT COUNT(*)::int FROM appointments a WHERE a.facility_id = f.id AND a.status = 'completed'
                   AND a.scheduled_at > NOW() - INTERVAL '12 months') AS visits_12m,
                (SELECT COUNT(DISTINCT a.patient_id)::int FROM appointments a WHERE a.facility_id = f.id AND a.status = 'completed') AS patients,
                (SELECT COUNT(*)::int FROM appointments a WHERE a.facility_id = f.id AND a.encounter_type = 'emergency') AS er_visits,
                (SELECT COUNT(*)::int FROM appointments a WHERE a.facility_id = f.id AND a.encounter_type = 'inpatient') AS admissions,
                (SELECT COUNT(*)::int FROM lab_results l WHERE l.facility_id = f.id) AS lab_results,
                (SELECT COUNT(*)::int FROM appointments a WHERE a.facility_id = f.id AND a.scheduled_at > NOW()
                   AND a.status IN ('pending','confirmed')) AS upcoming
         FROM facilities f
         ORDER BY CASE f.type WHEN 'hospital' THEN 0 WHEN 'primary_care' THEN 1 WHEN 'clinic' THEN 2 ELSE 3 END, f.name`
      ),
      query(
        `SELECT
           (SELECT COUNT(*)::int FROM users WHERE role = 'patient' AND district IS NOT NULL) AS residents,
           (SELECT COUNT(*)::int FROM appointments WHERE facility_id IS NOT NULL AND status = 'completed') AS visits,
           (SELECT COUNT(*)::int FROM (
              SELECT patient_id FROM appointments WHERE facility_id IS NOT NULL AND status = 'completed'
              GROUP BY patient_id HAVING COUNT(DISTINCT facility_id) >= 2) t) AS cross_facility_patients,
           (SELECT COUNT(*)::int FROM diagnoses WHERE facility_id IS NOT NULL) AS diagnoses,
           (SELECT COUNT(*)::int FROM medications WHERE facility_id IS NOT NULL AND status = 'active') AS active_medications`
      ),
      // Patient journeys: consecutive visits by the same patient at two different facilities
      query(
        `WITH seq AS (
           SELECT patient_id, facility_id,
                  LAG(facility_id) OVER (PARTITION BY patient_id ORDER BY scheduled_at) AS prev_facility
           FROM appointments WHERE facility_id IS NOT NULL AND status = 'completed')
         SELECT pf.name AS from_name, pf.type AS from_type, nf.name AS to_name, nf.type AS to_type,
                COUNT(*)::int AS transfers, COUNT(DISTINCT s.patient_id)::int AS patients
         FROM seq s
         JOIN facilities pf ON pf.id = s.prev_facility
         JOIN facilities nf ON nf.id = s.facility_id
         WHERE s.prev_facility <> s.facility_id
         GROUP BY pf.name, pf.type, nf.name, nf.type
         ORDER BY transfers DESC
         LIMIT 10`
      ),
      query(
        `SELECT district, COUNT(*)::int AS residents
         FROM users WHERE role = 'patient' AND district IS NOT NULL
         GROUP BY district ORDER BY residents DESC`
      ),
    ]);

    await logAudit(session.user.id, "VIEW_TOWN_OVERVIEW", "facilities", null, req);
    return ok({ facilities: facilities.rows, totals: totals.rows[0], flows: flows.rows, districts: districts.rows });
  } catch (err) {
    console.error("Town overview GET error:", err);
    return fail("Server error", 500);
  }
}
