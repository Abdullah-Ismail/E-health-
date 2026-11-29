import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { claimCreateSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const claims = await query(
      `SELECT c.*, a.reason AS appointment_reason, a.scheduled_at AS appointment_date,
              u.first_name AS doctor_first_name, u.last_name AS doctor_last_name
       FROM insurance_claims c
       LEFT JOIN appointments a ON c.appointment_id = a.id
       LEFT JOIN doctors d ON a.doctor_id = d.id
       LEFT JOIN users u ON d.user_id = u.id
       WHERE c.patient_id = $1
       ORDER BY c.submitted_at DESC`,
      [session.user.id]
    );

    const totals = await query<{ copay_paid: string; covered: string; pending: number }>(
      `SELECT COALESCE(SUM(copay) FILTER (WHERE status = 'paid'), 0) AS copay_paid,
              COALESCE(SUM(covered_amount) FILTER (WHERE status IN ('approved','paid')), 0) AS covered,
              COUNT(*) FILTER (WHERE status IN ('submitted','processing'))::int AS pending
       FROM insurance_claims WHERE patient_id = $1`,
      [session.user.id]
    );

    await logAudit(session.user.id, "VIEW_CLAIMS", "insurance_claims", null, req);
    return ok({ claims: claims.rows, totals: totals.rows[0] });
  } catch (err) {
    console.error("Claims GET error:", err);
    return fail("Server error", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const [body, err] = await parseBody(req, claimCreateSchema);
    if (err) return err;

    const appt = await query<{ id: string; patient_id: string; status: string; reason: string }>(
      "SELECT id, patient_id, status, reason FROM appointments WHERE id = $1",
      [body.appointmentId]
    );
    if (!appt.rows[0]) return fail("Appointment not found", 404);
    if (appt.rows[0].patient_id !== session.user.id) return fail("Forbidden", 403);
    if (appt.rows[0].status !== "completed") return fail("Claims can only be submitted for completed appointments", 400);

    const dupe = await query(
      "SELECT 1 FROM insurance_claims WHERE appointment_id = $1 AND status != 'rejected'",
      [body.appointmentId]
    );
    if (dupe.rows.length > 0) return fail("A claim for this appointment already exists", 409);

    const inserted = await query(
      `INSERT INTO insurance_claims (patient_id, appointment_id, amount, insurance_provider, policy_number, description, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'submitted') RETURNING *`,
      [session.user.id, body.appointmentId, body.amount, body.insuranceProvider, body.policyNumber, body.description || appt.rows[0].reason]
    );

    await logAudit(session.user.id, "SUBMIT_CLAIM", "insurance_claims", inserted.rows[0].id as string, req);
    return ok(inserted.rows[0], { status: 201, message: "Claim submitted" });
  } catch (err) {
    console.error("Claims POST error:", err);
    return fail("Server error", 500);
  }
}
