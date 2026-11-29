import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail } from "@/lib/api";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query(
      "UPDATE notifications SET read = TRUE WHERE id = $1 AND user_id = $2 RETURNING *",
      [params.id, session.user.id]
    );
    if (!result.rows[0]) return fail("Notification not found", 404);
    return ok(result.rows[0]);
  } catch (err) {
    console.error("Notification read error:", err);
    return fail("Server error", 500);
  }
}
