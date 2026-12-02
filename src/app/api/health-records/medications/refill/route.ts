import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { refillRequestSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";
import { routeRefillDoctor } from "@/lib/refills";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const [body, err] = await parseBody(req, refillRequestSchema);
    if (err) return err;

    const med = await query<{ id: string; name: string; prescribed_by: string | null; patient_id: string }>(
      "SELECT id, name, prescribed_by, patient_id FROM medications WHERE id = $1",
      [body.medicationId]
    );
    if (!med.rows[0]) return fail("Medication not found", 404);
    if (med.rows[0].patient_id !== session.user.id) return fail("Forbidden", 403);

    const existing = await query(
      "SELECT 1 FROM refill_requests WHERE medication_id = $1 AND status = 'pending'",
      [body.medicationId]
    );
    if (existing.rows.length > 0) return fail("A refill request for this medication is already pending", 409);

    const reviewer = await routeRefillDoctor(med.rows[0].prescribed_by, session.user.id);

    const inserted = await query(
      `INSERT INTO refill_requests (medication_id, patient_id, doctor_id)
       VALUES ($1, $2, $3) RETURNING *`,
      [body.medicationId, session.user.id, reviewer]
    );

    if (reviewer) {
      await createNotification(
        reviewer,
        "refill_request",
        "Medication refill requested",
        `${session.user.firstName} ${session.user.lastName} requested a refill of ${med.rows[0].name}.`,
        { medicationId: body.medicationId, patientId: session.user.id, refillRequestId: inserted.rows[0].id }
      );
    }

    await logAudit(session.user.id, "REQUEST_REFILL", "refill_requests", inserted.rows[0].id as string, req);
    return ok(inserted.rows[0], { status: 201, message: "Refill request sent to your doctor" });
  } catch (err) {
    console.error("Refill POST error:", err);
    return fail("Server error", 500);
  }
}
