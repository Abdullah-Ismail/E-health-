import { query } from "@/lib/db";
import { ok, fail } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * Town-simulator roster: the seeded Al-Rafidain residents and town doctors, so
 * the simulator's bridge can pair its residents with real accounts.
 *
 * Only available when SIM_MODE=true. It returns 404 otherwise, so it never
 * exists on a real deployment. It returns logins and national IDs of the
 * seeded demo accounts (all share the seed password), never password hashes.
 */
export async function GET() {
  if (process.env.SIM_MODE !== "true") return fail("Not found", 404);
  try {
    const [patients, doctors] = await Promise.all([
      query(
        `SELECT u.id, u.email, u.national_id AS "nationalId", u.first_name AS "firstName", u.last_name AS "lastName",
                to_char(u.date_of_birth, 'YYYY-MM-DD') AS "dateOfBirth", u.gender, u.district,
                COALESCE(ARRAY(
                  SELECT DISTINCT d.icd_code FROM diagnoses d
                  WHERE d.patient_id = u.id AND d.status IN ('active', 'chronic')
                ), '{}') AS "activeIcdCodes"
         FROM users u
         WHERE u.role = 'patient' AND u.email LIKE '%@town.ehealth.iq'
         ORDER BY u.date_of_birth`
      ),
      query(
        `SELECT u.id AS "userId", d.id AS "doctorId", u.email, u.first_name AS "firstName", u.last_name AS "lastName",
                d.specialization, f.id AS "facilityId", f.name AS "facilityName", f.type AS "facilityType",
                EXISTS (SELECT 1 FROM doctor_availability a WHERE a.doctor_id = d.id) AS "hasSchedule"
         FROM doctors d
         JOIN users u ON u.id = d.user_id
         LEFT JOIN facilities f ON f.id = d.facility_id
         WHERE d.is_active AND f.id IS NOT NULL
         ORDER BY f.name, u.last_name`
      ),
    ]);
    return ok({ patients: patients.rows, doctors: doctors.rows });
  } catch (err) {
    console.error("Sim roster GET error:", err);
    return fail("Server error", 500);
  }
}
