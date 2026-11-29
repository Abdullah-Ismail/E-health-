import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { vaccinationCreateSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query(
      "SELECT * FROM vaccinations WHERE patient_id = $1 ORDER BY administered_at DESC",
      [session.user.id]
    );

    await logAudit(session.user.id, "VIEW_VACCINATIONS", "vaccinations", null, req);
    return ok(result.rows);
  } catch (err) {
    console.error("Vaccinations GET error:", err);
    return fail("Server error", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const [body, err] = await parseBody(req, vaccinationCreateSchema);
    if (err) return err;

    const inserted = await query(
      `INSERT INTO vaccinations (patient_id, vaccine_name, dose, administered_at, next_due_date,
                                 batch_number, administered_by, location)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        session.user.id, body.vaccineName, body.dose || null, body.administeredAt,
        body.nextDueDate || null, body.batchNumber || null, body.administeredBy || null, body.location || null,
      ]
    );

    await logAudit(session.user.id, "ADD_VACCINATION", "vaccinations", inserted.rows[0].id as string, req);
    return ok(inserted.rows[0], { status: 201 });
  } catch (err) {
    console.error("Vaccinations POST error:", err);
    return fail("Server error", 500);
  }
}
