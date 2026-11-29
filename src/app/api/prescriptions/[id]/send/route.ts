import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { sendToPharmacySchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

const PHARMACY_WEBHOOK_URL = "https://pharmacy-api.example.com/receive";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const [body, err] = await parseBody(req, sendToPharmacySchema);
    if (err) return err;

    const rx = await query<{ id: string; patient_id: string; status: string }>(
      "SELECT id, patient_id, status FROM prescriptions WHERE id = $1",
      [params.id]
    );
    if (!rx.rows[0]) return fail("Prescription not found", 404);
    if (rx.rows[0].patient_id !== session.user.id) return fail("Forbidden", 403);
    if (rx.rows[0].status !== "active") return fail("Only active prescriptions can be sent to a pharmacy", 400);

    const pharmacy = await query<{ id: string; name: string }>(
      "SELECT id, name FROM healthcare_places WHERE id = $1 AND type = 'pharmacy'",
      [body.pharmacyId]
    );
    if (!pharmacy.rows[0]) return fail("Pharmacy not found", 404);

    const meds = await query(
      "SELECT name, dosage, frequency, duration, quantity, instructions FROM prescription_medications WHERE prescription_id = $1",
      [params.id]
    );

    await query(
      "UPDATE prescriptions SET pharmacy_id = $1, pharmacy_name = $2 WHERE id = $3",
      [pharmacy.rows[0].id, pharmacy.rows[0].name, params.id]
    );

    // Simulated pharmacy webhook — the endpoint doesn't exist, so failures are expected and ignored
    fetch(PHARMACY_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(3000),
      body: JSON.stringify({
        prescriptionId: params.id,
        patientNationalId: session.user.nationalId,
        pharmacyId: pharmacy.rows[0].id,
        medications: meds.rows,
        sentAt: new Date().toISOString(),
      }),
    }).catch(() => console.log(`[Pharmacy webhook simulated] prescription ${params.id} → ${pharmacy.rows[0].name}`));

    await logAudit(session.user.id, "SEND_PRESCRIPTION_TO_PHARMACY", "prescriptions", params.id, req, { pharmacyId: pharmacy.rows[0].id });
    return ok({ pharmacyName: pharmacy.rows[0].name }, { message: `Prescription sent to ${pharmacy.rows[0].name}` });
  } catch (err) {
    console.error("Prescription send error:", err);
    return fail("Server error", 500);
  }
}
