import { NextRequest } from "next/server";
import { query, getClient } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { doctorCanAccessPatient } from "@/lib/doctor";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { refillDecisionSchema } from "@/lib/validation-doctor";
import { ok, fail, parseBody } from "@/lib/api";

const DEFAULT_EXTEND_DAYS = 30;

/**
 * PATCH /api/doctor/refills/:id   { decision: "approve" | "reject", note?, extendDays? }
 *
 * Allowed for the doctor the request was routed to, or any doctor with a care
 * relationship to the patient (covering colleague at the same facility, family
 * physician). Approving extends the medication's end date (if it has one) by
 * extendDays from today or from its current end date, whichever is later, and
 * keeps it active. The patient is notified either way.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Refill request not found", 404);

    const [body, err] = await parseBody(req, refillDecisionSchema);
    if (err) return err;

    const found = await query<{ id: string; patient_id: string; doctor_id: string | null; status: string; medication_id: string; medication_name: string; dosage: string }>(
      `SELECT r.id, r.patient_id, r.doctor_id, r.status, r.medication_id, m.name AS medication_name, m.dosage
       FROM refill_requests r JOIN medications m ON m.id = r.medication_id
       WHERE r.id = $1`,
      [params.id]
    );
    const refill = found.rows[0];
    if (!refill) return fail("Refill request not found", 404);
    if (refill.doctor_id !== session.user.id && !(await doctorCanAccessPatient(session.user.id, refill.patient_id))) {
      return fail("Forbidden", 403);
    }
    if (refill.status !== "pending") return fail(`This refill request was already ${refill.status}`, 409);

    const approve = body.decision === "approve";
    const extendDays = approve ? body.extendDays ?? DEFAULT_EXTEND_DAYS : null;
    const note = body.note || null;

    const client = await getClient();
    let updated;
    try {
      await client.query("BEGIN");
      // status = 'pending' in the WHERE makes this safe against two doctors deciding at once.
      updated = await client.query(
        `UPDATE refill_requests
            SET status = $2, decided_at = NOW(), decided_by = $3, decision_note = $4, extended_days = $5
          WHERE id = $1 AND status = 'pending'
          RETURNING *`,
        [refill.id, approve ? "approved" : "rejected", session.user.id, note, extendDays]
      );
      if (updated.rows.length === 0) {
        await client.query("ROLLBACK");
        return fail("This refill request was already decided", 409);
      }
      if (approve) {
        await client.query(
          `UPDATE medications
              SET status = 'active',
                  end_date = CASE WHEN end_date IS NULL THEN NULL
                                  ELSE GREATEST(end_date, CURRENT_DATE) + $2::int END
            WHERE id = $1`,
          [refill.medication_id, extendDays]
        );
      }
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }

    const doctorName = `Dr. ${session.user.firstName} ${session.user.lastName}`;
    await createNotification(
      refill.patient_id,
      "refill_request",
      approve ? "Refill approved" : "Refill not approved",
      approve
        ? `${doctorName} approved your refill of ${refill.medication_name} (${refill.dosage}).${note ? ` Note: ${note}` : ""}`
        : `${doctorName} did not approve your refill of ${refill.medication_name}.${note ? ` Reason: ${note}` : " Please book a visit to review this medication."}`,
      { refillRequestId: refill.id, medicationId: refill.medication_id, decision: body.decision }
    );

    await logAudit(session.user.id, approve ? "APPROVE_REFILL" : "REJECT_REFILL", "refill_requests", refill.id, req, { patientId: refill.patient_id });
    return ok(updated.rows[0], { message: approve ? "Refill approved" : "Refill rejected" });
  } catch (err) {
    console.error("Doctor refill PATCH error:", err);
    return fail("Server error", 500);
  }
}
