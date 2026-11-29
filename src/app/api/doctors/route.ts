import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getNextAvailableSlot } from "@/lib/appointments";
import { ok, fail } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const sp = req.nextUrl.searchParams;
    const specialization = sp.get("specialization")?.trim();
    const name = sp.get("name")?.trim();
    const type = sp.get("type")?.trim(); // telemedicine | in-person
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(sp.get("limit") || "20", 10) || 20));

    const params: unknown[] = [];
    const where: string[] = ["d.is_active = TRUE"];
    if (specialization && specialization !== "All") {
      params.push(specialization);
      where.push(`d.specialization = $${params.length}`);
    }
    if (name) {
      params.push(`%${name}%`);
      where.push(`(u.first_name ILIKE $${params.length} OR u.last_name ILIKE $${params.length} OR (u.first_name || ' ' || u.last_name) ILIKE $${params.length})`);
    }
    if (type === "telemedicine") where.push("d.telemedicine = TRUE");
    if (type === "in-person") where.push("d.in_person = TRUE");

    params.push(limit, (page - 1) * limit);
    const result = await query(
      `SELECT d.id, d.specialization, d.hospital, d.bio, d.rating, d.telemedicine, d.in_person,
              d.fee, d.languages, d.education, d.experience_years,
              u.first_name, u.last_name,
              (SELECT COUNT(*)::int FROM reviews r WHERE r.doctor_id = d.id) AS review_count,
              COUNT(*) OVER()::int AS total
       FROM doctors d
       JOIN users u ON d.user_id = u.id
       WHERE ${where.join(" AND ")}
       ORDER BY d.rating DESC, u.last_name ASC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    // First free slot per doctor (page is capped at 50, typically ≤20)
    const doctors = await Promise.all(
      result.rows.map(async (d) => ({
        ...d,
        next_available_slot: await getNextAvailableSlot(d.id as string),
      }))
    );

    const total = (result.rows[0]?.total as number) ?? 0;
    return ok({ items: doctors, total, page, pageSize: limit, hasMore: page * limit < total });
  } catch (err) {
    console.error("Doctors GET error:", err);
    return fail("Server error", 500);
  }
}
