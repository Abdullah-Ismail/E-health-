import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { notificationPrefsSchema } from "@/lib/validation";
import { NOTIFICATION_TYPES } from "@/lib/notifications";
import { ok, fail, parseBody } from "@/lib/api";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const saved = await query<{ type: string; enabled: boolean }>(
      "SELECT type, enabled FROM notification_preferences WHERE user_id = $1",
      [session.user.id]
    );
    const map = new Map(saved.rows.map((r) => [r.type, r.enabled]));
    // Every known type, defaulting to enabled
    const prefs = NOTIFICATION_TYPES.map((type) => ({ type, enabled: map.get(type) ?? true }));
    return ok(prefs);
  } catch (err) {
    console.error("Preferences GET error:", err);
    return fail("Server error", 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const [body, err] = await parseBody(req, notificationPrefsSchema);
    if (err) return err;

    for (const pref of body.preferences) {
      await query(
        `INSERT INTO notification_preferences (user_id, type, enabled)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, type) DO UPDATE SET enabled = EXCLUDED.enabled`,
        [session.user.id, pref.type, pref.enabled]
      );
    }
    return ok(null, { message: "Preferences saved" });
  } catch (err) {
    console.error("Preferences PATCH error:", err);
    return fail("Server error", 500);
  }
}
