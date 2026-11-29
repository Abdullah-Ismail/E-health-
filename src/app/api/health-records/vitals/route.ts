import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { vitalsCreateSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query(
      `SELECT * FROM vital_signs
       WHERE patient_id = $1
       ORDER BY recorded_at DESC
       LIMIT 30`,
      [session.user.id]
    );

    await logAudit(session.user.id, "VIEW_VITALS", "vital_signs", null, req);
    return ok(result.rows);
  } catch (err) {
    console.error("Vitals GET error:", err);
    return fail("Server error", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const [body, err] = await parseBody(req, vitalsCreateSchema);
    if (err) return err;

    const hasAny = Object.values(body).some((v) => v !== null && v !== undefined);
    if (!hasAny) return fail("Enter at least one measurement", 400);

    // BMI: use submitted height, or the most recent recorded height
    let height = body.height ?? null;
    if (!height) {
      const prev = await query<{ height: string | null }>(
        "SELECT height FROM vital_signs WHERE patient_id = $1 AND height IS NOT NULL ORDER BY recorded_at DESC LIMIT 1",
        [session.user.id]
      );
      height = prev.rows[0]?.height ? parseFloat(prev.rows[0].height) : null;
    }
    let bmi: number | null = null;
    if (body.weight && height) {
      const meters = height / 100;
      bmi = Math.round((body.weight / (meters * meters)) * 10) / 10;
    }

    const inserted = await query(
      `INSERT INTO vital_signs (patient_id, blood_pressure_systolic, blood_pressure_diastolic,
                                heart_rate, temperature, oxygen_saturation, weight, height, bmi, blood_glucose)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [
        session.user.id,
        body.bloodPressureSystolic ?? null, body.bloodPressureDiastolic ?? null,
        body.heartRate ?? null, body.temperature ?? null, body.oxygenSaturation ?? null,
        body.weight ?? null, height, bmi, body.bloodGlucose ?? null,
      ]
    );

    await logAudit(session.user.id, "ADD_VITALS", "vital_signs", inserted.rows[0].id as string, req);
    return ok(inserted.rows[0], { status: 201 });
  } catch (err) {
    console.error("Vitals POST error:", err);
    return fail("Server error", 500);
  }
}
