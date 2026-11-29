import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getDoctorProfile } from "@/lib/doctor";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);

    const doctor = await getDoctorProfile(session.user.id);
    if (!doctor) return fail("Doctor profile not found", 404);

    const result = await query(
      `SELECT a.*, u.first_name AS patient_first_name, u.last_name AS patient_last_name,
              u.id AS patient_id, u.date_of_birth, u.phone AS patient_phone
       FROM appointments a
       JOIN users u ON a.patient_id = u.id
       WHERE a.doctor_id = $1
       ORDER BY a.scheduled_at DESC`,
      [doctor.doctorId]
    );

    await logAudit(session.user.id, "VIEW_DOCTOR_SCHEDULE", "appointments", null, req);
    return ok(result.rows);
  } catch (err) {
    console.error("Doctor appointments GET error:", err);
    return fail("Server error", 500);
  }
}
