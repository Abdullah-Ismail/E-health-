import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { allergyCreateSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query(
      "SELECT * FROM allergies WHERE patient_id = $1 ORDER BY recorded_at DESC",
      [session.user.id]
    );

    await logAudit(session.user.id, "VIEW_ALLERGIES", "allergies", null, req);
    return ok(result.rows);
  } catch (err) {
    console.error("Allergies GET error:", err);
    return fail("Server error", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const [body, err] = await parseBody(req, allergyCreateSchema);
    if (err) return err;

    const inserted = await query(
      `INSERT INTO allergies (patient_id, allergen, reaction, severity, self_reported)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [session.user.id, body.allergen, body.reaction || null, body.severity, session.user.role === "patient"]
    );

    await logAudit(session.actingAs?.guardianId ?? session.user.id, "ADD_ALLERGY", "allergies", inserted.rows[0].id as string, req, { patientId: session.user.id });
    return ok(inserted.rows[0], { status: 201 });
  } catch (err) {
    console.error("Allergies POST error:", err);
    return fail("Server error", 500);
  }
}
