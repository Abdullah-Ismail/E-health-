import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail } from "@/lib/api";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query(
      `SELECT d.id, d.specialization, d.hospital, d.bio, d.rating, d.telemedicine, d.in_person,
              d.fee, d.languages, d.education, d.experience_years, d.license_number,
              u.first_name, u.last_name, d.user_id
       FROM doctors d
       JOIN users u ON d.user_id = u.id
       WHERE d.id = $1 AND d.is_active = TRUE`,
      [params.id]
    );
    if (!result.rows[0]) return fail("Doctor not found", 404);

    const [reviews, availability] = await Promise.all([
      query(
        `SELECT r.id, r.rating, r.comment, r.created_at, u.first_name AS patient_first_name
         FROM reviews r
         JOIN users u ON r.patient_id = u.id
         WHERE r.doctor_id = $1
         ORDER BY r.created_at DESC
         LIMIT 20`,
        [params.id]
      ),
      query(
        `SELECT day_of_week, start_time, end_time FROM doctor_availability
         WHERE doctor_id = $1 ORDER BY day_of_week, start_time`,
        [params.id]
      ),
    ]);

    return ok({ ...result.rows[0], reviews: reviews.rows, availability: availability.rows });
  } catch (err) {
    console.error("Doctor GET error:", err);
    return fail("Server error", 500);
  }
}
