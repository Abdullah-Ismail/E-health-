import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail } from "@/lib/api";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query<{ specialization: string }>(
      "SELECT DISTINCT specialization FROM doctors WHERE is_active = TRUE ORDER BY specialization"
    );
    return ok(result.rows.map((r) => r.specialization));
  } catch (err) {
    console.error("Specializations GET error:", err);
    return fail("Server error", 500);
  }
}
