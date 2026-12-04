// Pharmacy side of the national record: a pharmacist finds a patient's
// e-prescriptions (national ID, prescription code or the QR from the
// patient's app) and records what was handed over.
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { fail } from "@/lib/api";
import type { AuthSession } from "@/types";
import type { NextResponse } from "next/server";

export interface PharmacyStaff { facilityId: string; facilityName: string; facilityCode: string }

export async function requirePharmacist(): Promise<[AuthSession, PharmacyStaff, null] | [null, null, NextResponse]> {
  const session = await getSession();
  if (!session) return [null, null, fail("Unauthorized", 401)];
  if (session.user.role !== "pharmacist") return [null, null, fail("Pharmacists only", 403)];
  const r = await query<{ facility_id: string; name: string; code: string }>(
    `SELECT s.facility_id, f.name, f.code FROM facility_staff s JOIN facilities f ON f.id = s.facility_id
     WHERE s.user_id = $1 AND f.type = 'pharmacy'`,
    [session.user.id]
  );
  if (!r.rows[0]) return [null, null, fail("Your account is not attached to a pharmacy", 403)];
  return [session, { facilityId: r.rows[0].facility_id, facilityName: r.rows[0].name, facilityCode: r.rows[0].code }, null];
}

/** What the pharmacist typed or scanned: national ID, prescription code, or the QR JSON from the patient's app. */
export function parseLookup(raw: string): { nationalId?: string; rxCode?: string; prescriptionId?: string } | null {
  const v = raw.trim();
  if (v.startsWith("{")) {
    try {
      const j = JSON.parse(v) as { prescriptionId?: string; nationalId?: string };
      if (j.prescriptionId && /^[0-9a-f-]{36}$/i.test(j.prescriptionId)) return { prescriptionId: j.prescriptionId, nationalId: j.nationalId };
    } catch { /* not JSON */ }
    return null;
  }
  const digits = v.replace(/\s/g, "");
  if (/^\d{12}$/.test(digits)) return { nationalId: digits };
  const code = v.replace(/^RX-?/i, "").toUpperCase();
  if (/^[0-9A-F]{8}$/.test(code)) return { rxCode: code };
  return null;
}

/** Prescriptions with lines and how much of each was already dispensed. */
export async function prescriptionsFor(where: { patientId?: string; prescriptionId?: string; rxCode?: string }) {
  const params: unknown[] = [];
  let cond = "";
  if (where.patientId) { params.push(where.patientId); cond = `p.patient_id = $1 AND p.status IN ('active','partially_dispensed') AND p.valid_until >= CURRENT_DATE`; }
  else if (where.prescriptionId) { params.push(where.prescriptionId); cond = "p.id = $1"; }
  else { params.push(where.rxCode); cond = "p.rx_code = $1"; }
  const r = await query(
    `SELECT p.id, p.rx_code, p.status, p.issued_at, p.valid_until, p.dispensed_at, p.patient_id,
            (p.valid_until < CURRENT_DATE) AS expired,
            du.first_name || ' ' || du.last_name AS doctor_name, d.specialization, f.name AS facility_name,
            COALESCE((SELECT json_agg(json_build_object(
                'id', pm.id, 'name', pm.name, 'dosage', pm.dosage, 'frequency', pm.frequency, 'duration', pm.duration,
                'quantity', pm.quantity, 'instructions', pm.instructions, 'atc_code', pm.atc_code,
                'dispensed', COALESCE((SELECT SUM(x.quantity) FROM dispensations x WHERE x.prescription_medication_id = pm.id), 0),
                'dispensed_lines', (SELECT COUNT(*) FROM dispensations x WHERE x.prescription_medication_id = pm.id)
              ) ORDER BY pm.name) FROM prescription_medications pm WHERE pm.prescription_id = p.id), '[]') AS medications,
            COALESCE((SELECT json_agg(json_build_object('at', x.dispensed_at, 'pharmacy', xf.name, 'name', pm.name, 'quantity', x.quantity, 'product', x.product) ORDER BY x.dispensed_at)
                      FROM dispensations x JOIN prescription_medications pm ON pm.id = x.prescription_medication_id
                      LEFT JOIN facilities xf ON xf.id = x.facility_id WHERE x.prescription_id = p.id), '[]') AS history
     FROM prescriptions p
     LEFT JOIN users du ON du.id = p.doctor_id
     LEFT JOIN doctors d ON d.user_id = p.doctor_id
     LEFT JOIN facilities f ON f.id = p.facility_id
     WHERE ${cond}
     ORDER BY p.issued_at DESC LIMIT 20`,
    params
  );
  return r.rows;
}

export async function patientSafetyInfo(patientId: string) {
  const [p, allergies, meds] = await Promise.all([
    query<{ id: string; first_name: string; last_name: string; national_id: string; date_of_birth: string; gender: string; age: number }>(
      `SELECT id, first_name, last_name, national_id, date_of_birth, gender, EXTRACT(YEAR FROM AGE(date_of_birth))::int AS age FROM users WHERE id = $1 AND role = 'patient'`, [patientId]),
    query<{ allergen: string; severity: string | null; reaction: string | null }>(`SELECT allergen, severity, reaction FROM allergies WHERE patient_id = $1`, [patientId]),
    query<{ name: string; dosage: string }>(`SELECT name, dosage FROM medications WHERE patient_id = $1 AND status = 'active' ORDER BY start_date DESC LIMIT 15`, [patientId]),
  ]);
  return p.rows[0] ? { patient: p.rows[0], allergies: allergies.rows, activeMedications: meds.rows } : null;
}
