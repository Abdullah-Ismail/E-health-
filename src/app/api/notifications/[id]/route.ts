import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail } from "@/lib/api";

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query(
      "DELETE FROM notifications WHERE id = $1 AND user_id = $2 RETURNING id",
      [params.id, session.user.id]
    );
    if (!result.rows[0]) return fail("Notification not found", 404);
    return ok(null, { message: "Notification deleted" });
  } catch (err) {
    console.error("Notification DELETE error:", err);
    return fail("Server error", 500);
  }
}
