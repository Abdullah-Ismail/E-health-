import { NextRequest } from "next/server";
import { getClient } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { doctorCanAccessPatient } from "@/lib/doctor";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { prescriptionIssueSchema } from "@/lib/validation-doctor";
import { ok, fail, parseBody } from "@/lib/api";
import { atcCode } from "@/lib/codes";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const client = await getClient();
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);
    if (!(await doctorCanAccessPatient(session.user.id, params.id))) return fail("Forbidden", 403);

    const [body, err] = await parseBody(req, prescriptionIssueSchema);
    if (err) return err;

    await client.query("BEGIN");

    const validUntil = new Date();
    validUntil.setDate(validUntil.getDate() + (body.validDays ?? 30));

    const rx = await client.query(
      `INSERT INTO prescriptions (patient_id, doctor_id, appointment_id, valid_until, status, facility_id)
       VALUES ($1, $2, $3, $4, 'active', (SELECT facility_id FROM doctors WHERE user_id = $2)) RETURNING *`,
      [params.id, session.user.id, body.appointmentId || null, validUntil.toISOString().slice(0, 10)]
    );
    const prescriptionId = rx.rows[0].id;

    for (const med of body.medications) {
      await client.query(
        `INSERT INTO prescription_medications (prescription_id, name, dosage, frequency, duration, quantity, instructions, atc_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [prescriptionId, med.name, med.dosage, med.frequency, med.duration || null, med.quantity || null, med.instructions || null, atcCode(med.name)]
      );
    }

    await client.query("COMMIT");

    await createNotification(
      params.id,
      "prescription",
      "New prescription issued",
      `Dr. ${session.user.firstName} ${session.user.lastName} issued a new prescription with ${body.medications.length} medication(s).`,
      { prescriptionId }
    );

    await logAudit(session.user.id, "ISSUE_PRESCRIPTION", "prescriptions", prescriptionId as string, req, { patientId: params.id });
    return ok(rx.rows[0], { status: 201 });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Issue prescription error:", err);
    return fail("Server error", 500);
  } finally {
    client.release();
  }
}
