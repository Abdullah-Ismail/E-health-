import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail } from "@/lib/api";
import { DISTRICT_CENTROIDS, distanceKm } from "@/lib/geo";

const BOOKABLE_TYPES = ["hospital", "primary_care", "clinic"] as const;

/**
 * Facilities a patient can book at (hospitals, primary health care centers,
 * clinics), with their departments and distance from the patient's district.
 * Query: ?type=hospital|primary_care|clinic
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const type = req.nextUrl.searchParams.get("type");
    if (type && !BOOKABLE_TYPES.includes(type as (typeof BOOKABLE_TYPES)[number])) return fail("Unknown facility type", 400);

    const [facilities, me] = await Promise.all([
      query<{
        id: string; name: string; name_ar: string | null; type: string; ownership: string; district: string | null;
        address: string | null; phone: string | null; latitude: string; longitude: string; beds: number | null;
        emergency_room: boolean; departments: { specialization: string; doctors: number }[]; doctor_count: number;
      }>(
        `SELECT f.id, f.name, f.name_ar, f.type, f.ownership, f.district, f.address, f.phone,
                f.latitude, f.longitude, f.beds, f.emergency_room,
                COALESCE((SELECT json_agg(json_build_object('specialization', s.specialization, 'doctors', s.n) ORDER BY s.specialization)
                          FROM (SELECT d.specialization, COUNT(*)::int AS n FROM doctors d
                                WHERE d.facility_id = f.id AND d.is_active AND d.in_person AND d.specialization <> 'Emergency Medicine'
                                GROUP BY d.specialization) s), '[]') AS departments,
                (SELECT COUNT(*)::int FROM doctors d WHERE d.facility_id = f.id AND d.is_active AND d.in_person AND d.specialization <> 'Emergency Medicine') AS doctor_count
         FROM facilities f
         WHERE f.type = ANY($1)`,
        [type ? [type] : BOOKABLE_TYPES]
      ),
      query<{ district: string | null; family_facility_id: string | null }>(
        `SELECT u.district, d.facility_id AS family_facility_id
         FROM users u LEFT JOIN doctors d ON d.id = u.family_doctor_id
         WHERE u.id = $1`,
        [session.user.id]
      ),
    ]);

    const district = me.rows[0]?.district ?? null;
    const home = district ? DISTRICT_CENTROIDS[district] ?? null : null;
    const familyFacilityId = me.rows[0]?.family_facility_id ?? null;

    const items = facilities.rows
      .map((f) => ({
        ...f,
        is_family_facility: f.id === familyFacilityId,
        distance_km: home && f.latitude && f.longitude
          ? Math.round(distanceKm(home, { lat: parseFloat(f.latitude), lng: parseFloat(f.longitude) }) * 10) / 10
          : null,
      }))
      .sort((a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999) || a.name.localeCompare(b.name));

    return ok({ home: home && district ? { district, ...home } : null, facilities: items });
  } catch (err) {
    console.error("Facilities GET error:", err);
    return fail("Server error", 500);
  }
}
