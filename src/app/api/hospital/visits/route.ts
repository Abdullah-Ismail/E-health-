import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { requireFacilityStaff } from "@/lib/facility";
import { ok, fail } from "@/lib/api";

/** Visits at this facility on one day (?date=YYYY-MM-DD, default today). */
export async function GET(req: NextRequest) {
  try {
    const [, staff, deny] = await requireFacilityStaff();
    if (deny) return deny;

    const raw = new URL(req.url).searchParams.get("date");
    const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(Date.parse(raw)) ? raw : null;

    const r = await query(
      `SELECT a.id, a.patient_id, a.scheduled_at, a.status, a.reason, a.encounter_type, a.type, a.checked_in_at, a.queue_number, a.triage_level,
              p.first_name, p.last_name, p.gender, EXTRACT(YEAR FROM AGE(p.date_of_birth))::int AS age,
              du.first_name AS doctor_first_name, du.last_name AS doctor_last_name, d.specialization,
              (SELECT COUNT(*)::int FROM lab_results l WHERE l.appointment_id = a.id) AS lab_count,
              (SELECT COUNT(*)::int FROM imaging_studies i WHERE i.appointment_id = a.id) AS imaging_count
       FROM appointments a
       JOIN users p ON p.id = a.patient_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN users du ON du.id = d.user_id
       WHERE COALESCE(a.facility_id, d.facility_id) = $1
         AND (a.scheduled_at::date = COALESCE($2::date, CURRENT_DATE) OR a.checked_in_at::date = COALESCE($2::date, CURRENT_DATE))
       ORDER BY a.scheduled_at`,
      [staff.facilityId, date]
    );
    return ok({ date: date ?? new Date().toISOString().slice(0, 10), items: r.rows });
  } catch (err) {
    console.error("Hospital visits error:", err);
    return fail("Server error", 500);
  }
}
