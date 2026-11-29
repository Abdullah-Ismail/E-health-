import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

    const patientId = session.user.id;

    const [diagnoses, medications, labResults, vaccinations, allergies, vitals] = await Promise.all([
      query("SELECT * FROM diagnoses WHERE patient_id = $1 ORDER BY diagnosed_at DESC", [patientId]),
      query("SELECT * FROM medications WHERE patient_id = $1 AND status = 'active' ORDER BY start_date DESC", [patientId]),
      query("SELECT * FROM lab_results WHERE patient_id = $1 ORDER BY tested_at DESC LIMIT 20", [patientId]),
      query("SELECT * FROM vaccinations WHERE patient_id = $1 ORDER BY administered_at DESC", [patientId]),
      query("SELECT * FROM allergies WHERE patient_id = $1", [patientId]),
      query("SELECT * FROM vital_signs WHERE patient_id = $1 ORDER BY recorded_at DESC LIMIT 1", [patientId]),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        diagnoses: diagnoses.rows,
        medications: medications.rows,
        labResults: labResults.rows,
        vaccinations: vaccinations.rows,
        allergies: allergies.rows,
        latestVitals: vitals.rows[0] || null,
      },
    });
  } catch (err) {
    console.error("Health records error:", err);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
