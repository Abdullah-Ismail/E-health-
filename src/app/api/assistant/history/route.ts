import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query(
      `SELECT id, role, content, created_at FROM (
         SELECT id, role, content, created_at FROM chat_messages
         WHERE patient_id = $1 ORDER BY created_at DESC LIMIT 50
       ) sub ORDER BY created_at ASC`,
      [session.user.id]
    );
    return ok(result.rows);
  } catch (err) {
    console.error("Chat history GET error:", err);
    return fail("Server error", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    await query("DELETE FROM chat_messages WHERE patient_id = $1", [session.user.id]);
    await logAudit(session.user.id, "CLEAR_CHAT_HISTORY", "chat_messages", null, req);
    return ok(null, { message: "Chat history cleared" });
  } catch (err) {
    console.error("Chat history DELETE error:", err);
    return fail("Server error", 500);
  }
}
