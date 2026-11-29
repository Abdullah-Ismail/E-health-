import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail } from "@/lib/api";

export async function PATCH() {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    await query("UPDATE notifications SET read = TRUE WHERE user_id = $1 AND read = FALSE", [session.user.id]);
    return ok(null, { message: "All notifications marked as read" });
  } catch (err) {
    console.error("Read-all error:", err);
    return fail("Server error", 500);
  }
}
