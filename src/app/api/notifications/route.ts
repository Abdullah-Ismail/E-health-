import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail } from "@/lib/api";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query(
      "SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50",
      [session.user.id]
    );
    return ok(result.rows);
  } catch (err) {
    console.error("Notifications GET error:", err);
    return fail("Server error", 500);
  }
}
