import { query } from "@/lib/db";
import { requirePharmacist } from "@/lib/pharmacy";
import { ok, fail } from "@/lib/api";

/** What this pharmacy dispensed today. */
export async function GET() {
  try {
    const [, staff, deny] = await requirePharmacist();
    if (deny) return deny;
    const r = await query(
      `SELECT x.id, x.dispensed_at, x.quantity, x.product, pm.name, pm.dosage, p.rx_code,
              u.first_name || ' ' || LEFT(u.last_name, 1) || '.' AS patient
       FROM dispensations x JOIN prescription_medications pm ON pm.id = x.prescription_medication_id
       JOIN prescriptions p ON p.id = x.prescription_id JOIN users u ON u.id = p.patient_id
       WHERE x.facility_id = $1 AND x.dispensed_at >= CURRENT_DATE ORDER BY x.dispensed_at DESC LIMIT 100`,
      [staff.facilityId]
    );
    return ok({ pharmacy: staff.facilityName, items: r.rows });
  } catch (e) {
    console.error("Pharmacy today error:", e);
    return fail("Server error", 500);
  }
}
