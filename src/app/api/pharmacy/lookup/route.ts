import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requirePharmacist, parseLookup, prescriptionsFor, patientSafetyInfo } from "@/lib/pharmacy";
import { rateLimit } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.object({ q: z.string().trim().min(6).max(500) });

/**
 * Find e-prescriptions to dispense: by the patient's national ID (all valid
 * prescriptions), by the 8-character prescription code, or by the QR shown in
 * the patient's app. Returns allergies and current medicines for a safety check.
 * Every lookup that finds a patient goes into that patient's access log.
 */
export async function POST(req: NextRequest) {
  try {
    const [session, staff, deny] = await requirePharmacist();
    if (deny) return deny;
    const limit = rateLimit(`pharmacy-lookup:${session.user.id}`, 60, 10 * 60 * 1000);
    if (!limit.ok) return fail("Too many lookups. Try again in a few minutes.", 429);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const parsed = parseLookup(body.q);
    if (!parsed) return fail("Type a 12-digit national ID or the 8-character prescription code, or scan the QR", 400);

    let patientId: string | null = null;
    let rows;
    if (parsed.nationalId && !parsed.prescriptionId) {
      const u = await query<{ id: string }>("SELECT id FROM users WHERE national_id = $1 AND role = 'patient'", [parsed.nationalId]);
      if (!u.rows[0]) return fail("No patient with this national ID", 404);
      patientId = u.rows[0].id;
      rows = await prescriptionsFor({ patientId });
    } else {
      rows = await prescriptionsFor(parsed.prescriptionId ? { prescriptionId: parsed.prescriptionId } : { rxCode: parsed.rxCode });
      if (!rows[0]) return fail("No prescription with this code", 404);
      patientId = rows[0].patient_id as string;
      // The QR carries the national ID too: it must belong to the same patient
      if (parsed.nationalId) {
        const u = await query("SELECT 1 FROM users WHERE id = $1 AND national_id = $2", [patientId, parsed.nationalId]);
        if (!u.rows[0]) return fail("This QR code doesn't match the prescription", 400);
      }
    }
    const safety = await patientSafetyInfo(patientId!);
    if (!safety) return fail("Patient not found", 404);
    await logAudit(session.user.id, "PHARMACY_VIEW_PRESCRIPTIONS", "prescriptions", rows[0]?.id ?? null, req,
      { patientId, facilityId: staff.facilityId, by: parsed.nationalId && !parsed.prescriptionId ? "national_id" : parsed.prescriptionId ? "qr" : "rx_code" });
    return ok({ ...safety, prescriptions: rows });
  } catch (e) {
    console.error("Pharmacy lookup error:", e);
    return fail("Server error", 500);
  }
}
