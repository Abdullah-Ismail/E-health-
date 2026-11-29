import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail } from "@/lib/api";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read = FALSE",
      [session.user.id]
    );
    return ok({ count: result.rows[0]?.count ?? 0 });
  } catch (err) {
    console.error("Notification count error:", err);
    return fail("Server error", 500);
  }
}
