import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getNextAvailableSlot } from "@/lib/appointments";
import { ok, fail } from "@/lib/api";

/** One facility with the doctors who see patients there (grouped client-side by department). */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return fail("Facility not found", 404);

    const facility = await query(
      `SELECT id, name, name_ar, type, ownership, district, address, phone, latitude, longitude, beds, emergency_room
       FROM facilities WHERE id = $1`,
      [params.id]
    );
    if (!facility.rows[0]) return fail("Facility not found", 404);

    const doctors = await query(
      `SELECT d.id, d.specialization, d.rating, d.fee, d.telemedicine, d.in_person, d.experience_years, d.languages,
              u.first_name, u.last_name, u.gender,
              (SELECT COUNT(*)::int FROM reviews r WHERE r.doctor_id = d.id) AS review_count
       FROM doctors d JOIN users u ON u.id = d.user_id
       WHERE d.facility_id = $1 AND d.is_active AND d.in_person
         AND d.specialization <> 'Emergency Medicine' -- ER is walk-in only (see front-desk check-in)
       ORDER BY d.specialization, d.rating DESC, u.last_name`,
      [params.id]
    );
    const withSlots = await Promise.all(
      doctors.rows.map(async (d) => ({ ...d, next_available_slot: await getNextAvailableSlot(d.id as string) }))
    );

    return ok({ facility: facility.rows[0], doctors: withSlots });
  } catch (err) {
    console.error("Facility GET error:", err);
    return fail("Server error", 500);
  }
}
