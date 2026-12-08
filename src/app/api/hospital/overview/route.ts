import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireFacilityStaff } from "@/lib/facility";
import { ok, fail } from "@/lib/api";

/**
 * Facility dashboard numbers for the signed-in hospital account.
 * ?days=30|90|365 (default 365) sets the reporting window.
 */
export async function GET(req: NextRequest) {
  try {
    const [, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;

    const daysParam = Number(new URL(req.url).searchParams.get("days"));
    const days = [30, 90, 365].includes(daysParam) ? daysParam : 365;
    const f = staff.facilityId;
    // Visits at this facility: the appointment's facility, else its doctor's.
    const AT_FACILITY = `COALESCE(a.facility_id, d.facility_id) = $1`;

    const [today, period, doctors, records, shared, series, topDx, departments, ratings, openReports] = await Promise.all([
      query<{ booked: number; checked_in: number; emergency: number; waiting: number }>(
        `SELECT COUNT(*) FILTER (WHERE a.status != 'cancelled')::int AS booked,
                COUNT(*) FILTER (WHERE a.checked_in_at IS NOT NULL)::int AS checked_in,
                COUNT(*) FILTER (WHERE a.encounter_type = 'emergency' AND a.status != 'cancelled')::int AS emergency,
                COUNT(*) FILTER (WHERE a.checked_in_at IS NOT NULL AND a.status = 'confirmed')::int AS waiting
         FROM appointments a JOIN doctors d ON d.id = a.doctor_id
         WHERE ${AT_FACILITY} AND (a.scheduled_at::date = CURRENT_DATE OR a.checked_in_at::date = CURRENT_DATE)`,
        [f]
      ),
      query<{ visits: number; patients: number; emergency: number; admissions: number; upcoming: number }>(
        `SELECT COUNT(*) FILTER (WHERE a.scheduled_at <= NOW())::int AS visits,
                COUNT(DISTINCT a.patient_id) FILTER (WHERE a.scheduled_at <= NOW())::int AS patients,
                COUNT(*) FILTER (WHERE a.scheduled_at <= NOW() AND a.encounter_type = 'emergency')::int AS emergency,
                COUNT(*) FILTER (WHERE a.scheduled_at <= NOW() AND a.encounter_type = 'inpatient')::int AS admissions,
                COUNT(*) FILTER (WHERE a.scheduled_at > NOW())::int AS upcoming
         FROM appointments a JOIN doctors d ON d.id = a.doctor_id
         WHERE ${AT_FACILITY} AND a.status != 'cancelled'
           AND a.scheduled_at > NOW() - make_interval(days => $2)`,
        [f, days]
      ),
      query<{ active: number; total: number }>(
        `SELECT COUNT(*) FILTER (WHERE is_active)::int AS active, COUNT(*)::int AS total FROM doctors WHERE facility_id = $1`,
        [f]
      ),
      query<{ labs: number; imaging: number; diagnoses: number }>(
        `SELECT (SELECT COUNT(*)::int FROM lab_results WHERE facility_id = $1 AND tested_at > NOW() - make_interval(days => $2)) AS labs,
                (SELECT COUNT(*)::int FROM imaging_studies WHERE facility_id = $1 AND performed_at > NOW() - make_interval(days => $2)) AS imaging,
                (SELECT COUNT(*)::int FROM diagnoses WHERE facility_id = $1 AND diagnosed_at > NOW() - make_interval(days => $2)) AS diagnoses`,
        [f, days]
      ),
      // The value of the shared record: patients seen here who also have
      // records from somewhere else, so staff here could see that history.
      query<{ seen: number; with_outside_records: number; outside_records: number }>(
        `WITH seen AS (
           SELECT DISTINCT a.patient_id FROM appointments a JOIN doctors d ON d.id = a.doctor_id
           WHERE ${AT_FACILITY} AND a.status != 'cancelled' AND a.scheduled_at <= NOW()
             AND a.scheduled_at > NOW() - make_interval(days => $2)
         ), outside AS (
           SELECT patient_id, COUNT(*) AS n FROM (
             SELECT patient_id, facility_id FROM diagnoses WHERE patient_id IN (SELECT patient_id FROM seen)
             UNION ALL SELECT patient_id, facility_id FROM lab_results WHERE patient_id IN (SELECT patient_id FROM seen)
             UNION ALL SELECT patient_id, facility_id FROM imaging_studies WHERE patient_id IN (SELECT patient_id FROM seen)
             UNION ALL SELECT patient_id, facility_id FROM medications WHERE patient_id IN (SELECT patient_id FROM seen)
           ) r WHERE r.facility_id IS NOT NULL AND r.facility_id != $1
           GROUP BY patient_id
         )
         SELECT (SELECT COUNT(*)::int FROM seen) AS seen,
                (SELECT COUNT(*)::int FROM outside) AS with_outside_records,
                (SELECT COALESCE(SUM(n), 0)::int FROM outside) AS outside_records`,
        [f, days]
      ),
      // Visits per week (or per day for the 30-day window), split by encounter type
      query<{ bucket: string; outpatient: number; emergency: number; inpatient: number }>(
        `SELECT to_char(date_trunc($3, a.scheduled_at), 'YYYY-MM-DD') AS bucket,
                COUNT(*) FILTER (WHERE COALESCE(a.encounter_type, 'outpatient') = 'outpatient')::int AS outpatient,
                COUNT(*) FILTER (WHERE a.encounter_type = 'emergency')::int AS emergency,
                COUNT(*) FILTER (WHERE a.encounter_type = 'inpatient')::int AS inpatient
         FROM appointments a JOIN doctors d ON d.id = a.doctor_id
         WHERE ${AT_FACILITY} AND a.status != 'cancelled' AND a.scheduled_at <= NOW()
           AND a.scheduled_at > NOW() - make_interval(days => $2)
         GROUP BY 1 ORDER BY 1`,
        [f, days, days <= 30 ? "day" : days <= 90 ? "week" : "month"]
      ),
      query<{ icd_code: string; description: string; n: number }>(
        `SELECT icd_code, MIN(description) AS description, COUNT(*)::int AS n
         FROM diagnoses WHERE facility_id = $1 AND diagnosed_at > NOW() - make_interval(days => $2)
         GROUP BY icd_code ORDER BY n DESC, icd_code LIMIT 8`,
        [f, days]
      ),
      query<{ specialization: string; doctors: number; visits: number }>(
        `SELECT d.specialization, COUNT(DISTINCT d.id)::int AS doctors,
                COUNT(a.id) FILTER (WHERE a.status != 'cancelled' AND a.scheduled_at <= NOW()
                                     AND a.scheduled_at > NOW() - make_interval(days => $2))::int AS visits
         FROM doctors d LEFT JOIN appointments a ON a.doctor_id = d.id AND COALESCE(a.facility_id, d.facility_id) = $1
         WHERE d.facility_id = $1 AND d.is_active
         GROUP BY d.specialization ORDER BY visits DESC, d.specialization`,
        [f, days]
      ),
      // Patients' star ratings of visits here, with the latest comments
      query<{ average: string | null; count: number; comments: { stars: number; comment: string; created_at: string }[] }>(
        `SELECT ROUND(AVG(stars)::numeric, 1)::text AS average, COUNT(*)::int AS count,
                COALESCE((SELECT json_agg(c) FROM (SELECT stars, comment, created_at FROM visit_ratings
                  WHERE facility_id = $1 AND comment IS NOT NULL AND created_at > NOW() - make_interval(days => $2) ORDER BY created_at DESC LIMIT 3) c), '[]') AS comments
         FROM visit_ratings WHERE facility_id = $1 AND created_at > NOW() - make_interval(days => $2)`,
        [f, days]
      ),
      query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM report_requests WHERE facility_id = $1 AND status = 'requested'`, [f]),
    ]);

    return ok({
      facility: {
        id: staff.facilityId, code: staff.facilityCode, name: staff.facilityName, type: staff.facilityType,
        ownership: staff.ownership, beds: staff.beds, emergencyRoom: staff.emergencyRoom,
      },
      days,
      bucket: days <= 30 ? "day" : days <= 90 ? "week" : "month",
      today: today.rows[0],
      period: period.rows[0],
      doctors: doctors.rows[0],
      records: records.rows[0],
      shared: shared.rows[0],
      series: series.rows,
      topDiagnoses: topDx.rows,
      departments: departments.rows,
      ratings: ratings.rows[0],
      openReportRequests: openReports.rows[0].n,
    });
  } catch (err) {
    console.error("Hospital overview error:", err);
    return fail("Server error", 500);
  }
}
