import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getDoctorProfile } from "@/lib/doctor";
import { ok, fail } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);

    const doctor = await getDoctorProfile(session.user.id);
    if (!doctor) return fail("Doctor profile not found", 404);

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search");

    const params: unknown[] = [doctor.doctorId];
    let searchClause = "";
    if (search) {
      params.push(`%${search}%`);
      searchClause = `AND (u.first_name ILIKE $${params.length} OR u.last_name ILIKE $${params.length})`;
    }

    const result = await query(
      `SELECT
         u.id, u.first_name, u.last_name, u.gender, u.date_of_birth, u.phone, u.blood_type,
         EXTRACT(YEAR FROM AGE(u.date_of_birth))::int AS age,
         MAX(a.scheduled_at) AS last_appointment,
         COUNT(DISTINCT a.id)::int AS appointment_count,
         (SELECT COUNT(*)::int FROM diagnoses d WHERE d.patient_id = u.id AND d.status IN ('active','chronic')) AS active_diagnosis_count,
         (SELECT COUNT(*)::int FROM allergies al WHERE al.patient_id = u.id) AS allergy_count
       FROM appointments a
       JOIN users u ON a.patient_id = u.id
       WHERE a.doctor_id = $1 ${searchClause}
       GROUP BY u.id
       ORDER BY last_appointment DESC`,
      params
    );

    return ok(result.rows);
  } catch (err) {
    console.error("Doctor patients GET error:", err);
    return fail("Server error", 500);
  }
}
