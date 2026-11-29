import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { reviewCreateSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const [body, err] = await parseBody(req, reviewCreateSchema);
    if (err) return err;

    // The appointment must be the patient's own, completed, and with this doctor
    const appt = await query<{ id: string; patient_id: string; doctor_id: string; status: string }>(
      "SELECT id, patient_id, doctor_id, status FROM appointments WHERE id = $1",
      [body.appointmentId]
    );
    if (!appt.rows[0]) return fail("Appointment not found", 404);
    if (appt.rows[0].patient_id !== session.user.id) return fail("Forbidden", 403);
    if (appt.rows[0].doctor_id !== params.id) return fail("Appointment is not with this doctor", 400);
    if (appt.rows[0].status !== "completed") return fail("You can only review completed appointments", 400);

    const dupe = await query("SELECT 1 FROM reviews WHERE appointment_id = $1", [body.appointmentId]);
    if (dupe.rows.length > 0) return fail("You already reviewed this appointment", 409);

    const inserted = await query(
      `INSERT INTO reviews (appointment_id, patient_id, doctor_id, rating, comment)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [body.appointmentId, session.user.id, params.id, body.rating, body.comment || null]
    );

    // Keep doctors.rating in sync with the review average
    await query(
      `UPDATE doctors SET rating = (SELECT ROUND(AVG(rating)::numeric, 2) FROM reviews WHERE doctor_id = $1)
       WHERE id = $1`,
      [params.id]
    );

    await logAudit(session.user.id, "SUBMIT_REVIEW", "reviews", inserted.rows[0].id as string, req);
    return ok(inserted.rows[0], { status: 201, message: "Review submitted" });
  } catch (err) {
    console.error("Review POST error:", err);
    return fail("Server error", 500);
  }
}
