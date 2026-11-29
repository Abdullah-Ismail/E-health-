import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail } from "@/lib/api";

// Central Amman fallback when the user denies geolocation
const DEFAULT_LAT = 31.9539;
const DEFAULT_LNG = 35.9106;

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const sp = req.nextUrl.searchParams;
    const type = sp.get("type");
    const lat = parseFloat(sp.get("lat") || "") || DEFAULT_LAT;
    const lng = parseFloat(sp.get("lng") || "") || DEFAULT_LNG;
    const radius = Math.min(100, Math.max(0.5, parseFloat(sp.get("radius") || "20") || 20));

    const params: unknown[] = [lat, lng, radius];
    let typeFilter = "";
    if (type && ["hospital", "lab", "pharmacy", "emergency"].includes(type)) {
      params.push(type);
      typeFilter = `AND type = $4`;
    }

    // Haversine distance in km
    const result = await query(
      `SELECT *,
              (6371 * acos(
                LEAST(1.0, cos(radians($1)) * cos(radians(latitude)) *
                cos(radians(longitude) - radians($2)) +
                sin(radians($1)) * sin(radians(latitude)))
              )) AS distance_km
       FROM healthcare_places
       WHERE (6371 * acos(
               LEAST(1.0, cos(radians($1)) * cos(radians(latitude)) *
               cos(radians(longitude) - radians($2)) +
               sin(radians($1)) * sin(radians(latitude)))
             )) < $3
       ${typeFilter}
       ORDER BY distance_km ASC
       LIMIT 100`,
      params
    );

    return ok(result.rows);
  } catch (err) {
    console.error("Places GET error:", err);
    return fail("Server error", 500);
  }
}
