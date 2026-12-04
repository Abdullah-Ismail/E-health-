import { NextRequest } from "next/server";
import { z } from "zod";
import pool from "@/lib/db";
import { requirePharmacist } from "@/lib/pharmacy";
import { createNotification } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.object({
  lines: z.array(z.object({
    medicationId: z.string().uuid(),
    quantity: z.number().int().min(1).max(1000),
    product: z.string().trim().max(200).optional().or(z.literal("")),
    batchNumber: z.string().trim().max(100).optional().or(z.literal("")),
    note: z.string().trim().max(500).optional().or(z.literal("")),
  })).min(1, "Choose at least one medicine").max(30),
});

/**
 * Record what was handed over. A line can be dispensed in parts up to the
 * prescribed quantity. The prescription becomes "dispensed" when every line
 * is complete, otherwise "partially_dispensed". The patient is notified.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const client = await pool.connect();
  try {
    const [session, staff, deny] = await requirePharmacist();
    if (deny) return deny;
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Prescription not found", 404);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;

    await client.query("BEGIN");
    const rx = await client.query<{ id: string; patient_id: string; status: string; expired: boolean; rx_code: string }>(
      `SELECT id, patient_id, status, (valid_until < CURRENT_DATE) AS expired, rx_code FROM prescriptions WHERE id = $1 FOR UPDATE`, [params.id]);
    const p = rx.rows[0];
    if (!p) { await client.query("ROLLBACK"); return fail("Prescription not found", 404); }
    if (p.expired) { await client.query("ROLLBACK"); return fail("This prescription has expired", 409); }
    if (!["active", "partially_dispensed"].includes(p.status)) { await client.query("ROLLBACK"); return fail(`This prescription is ${p.status.replace("_", " ")}`, 409); }

    const lines = await client.query<{ id: string; name: string; quantity: number | null; dispensed: number }>(
      `SELECT pm.id, pm.name, pm.quantity, COALESCE((SELECT SUM(x.quantity) FROM dispensations x WHERE x.prescription_medication_id = pm.id), 0)::int AS dispensed
       FROM prescription_medications pm WHERE pm.prescription_id = $1`, [p.id]);
    const byId = new Map(lines.rows.map((l) => [l.id, l]));
    for (const l of body.lines) {
      const line = byId.get(l.medicationId);
      if (!line) { await client.query("ROLLBACK"); return fail("A medicine is not on this prescription", 400); }
      // Lines without a prescribed quantity count as one pack, dispensed once
      const max = line.quantity ?? 1;
      if (line.dispensed + l.quantity > max) {
        await client.query("ROLLBACK");
        return fail(`${line.name}: only ${Math.max(0, max - line.dispensed)} left to dispense`, 400);
      }
      await client.query(
        `INSERT INTO dispensations (prescription_id, prescription_medication_id, facility_id, pharmacist_id, quantity, product, batch_number, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [p.id, line.id, staff.facilityId, session.user.id, l.quantity, l.product || null, l.batchNumber || null, l.note || null]
      );
      line.dispensed += l.quantity;
    }
    const complete = lines.rows.every((l) => l.dispensed >= (l.quantity ?? 1));
    const status = complete ? "dispensed" : "partially_dispensed";
    await client.query(
      `UPDATE prescriptions SET status = $2::varchar, dispensed_at = CASE WHEN $2::varchar = 'dispensed' THEN NOW() ELSE dispensed_at END,
         pharmacy_id = $3, pharmacy_name = $4 WHERE id = $1`,
      [p.id, status, staff.facilityId, staff.facilityName]
    );
    await client.query("COMMIT");

    await logAudit(session.user.id, "DISPENSE_PRESCRIPTION", "prescriptions", p.id, req, { patientId: p.patient_id, facilityId: staff.facilityId, lines: body.lines.length, status });
    await createNotification(p.patient_id, "prescription", complete ? "Prescription dispensed" : "Prescription partly dispensed",
      `${staff.facilityName} gave you ${body.lines.map((l) => byId.get(l.medicationId)!.name).join(", ")} (prescription ${p.rx_code}).` +
      (complete ? "" : " The rest can be collected later at any pharmacy while the prescription is valid."), { prescriptionId: p.id });
    return ok({ status }, { message: complete ? "Dispensed" : "Partly dispensed" });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Dispense error:", e);
    return fail("Server error", 500);
  } finally {
    client.release();
  }
}
