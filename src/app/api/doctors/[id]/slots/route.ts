import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getAvailableSlots } from "@/lib/appointments";
import { ok, fail } from "@/lib/api";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const doctor = await query("SELECT id FROM doctors WHERE id = $1 AND is_active = TRUE", [params.id]);
    if (!doctor.rows[0]) return fail("Doctor not found", 404);

    const days = Math.min(30, Math.max(1, parseInt(req.nextUrl.searchParams.get("days") || "14", 10) || 14));
    const slots = await getAvailableSlots(params.id, days);
    return ok(slots);
  } catch (err) {
    console.error("Slots GET error:", err);
    return fail("Server error", 500);
  }
}
