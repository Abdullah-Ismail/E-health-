import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { doctorCanAccessPatient } from "@/lib/doctor";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { doctorMedicationCreateSchema } from "@/lib/validation-doctor";
import { ok, fail, parseBody } from "@/lib/api";
import { atcCode } from "@/lib/codes";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "doctor") return fail("Doctors only", 403);
    if (!(await doctorCanAccessPatient(session.user.id, params.id))) return fail("Forbidden", 403);

    const [body, err] = await parseBody(req, doctorMedicationCreateSchema);
    if (err) return err;

    const inserted = await query(
      `INSERT INTO medications (patient_id, prescribed_by, name, dosage, frequency, start_date, end_date, status, notes, facility_id, atc_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', $8, (SELECT facility_id FROM doctors WHERE user_id = $2), $9) RETURNING *`,
      [params.id, session.user.id, body.name, body.dosage, body.frequency, body.startDate, body.endDate || null, body.notes || null, atcCode(body.name)]
    );

    await createNotification(
      params.id,
      "prescription",
      "New medication added",
      `Dr. ${session.user.firstName} ${session.user.lastName} added ${body.name} (${body.dosage}) to your medications.`,
      { medicationId: inserted.rows[0].id }
    );

    await logAudit(session.user.id, "ADD_MEDICATION", "medications", inserted.rows[0].id as string, req, { patientId: params.id });
    return ok(inserted.rows[0], { status: 201 });
  } catch (err) {
    console.error("Doctor add medication error:", err);
    return fail("Server error", 500);
  }
}
