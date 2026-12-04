import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession, verifyPassword, hashPassword } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { passwordChangeSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.actingAs) return fail("Switch back to your own record to change your password", 403);

    const [body, err] = await parseBody(req, passwordChangeSchema);
    if (err) return err;

    const current = await query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE id = $1",
      [session.user.id]
    );
    const valid = await verifyPassword(body.currentPassword, current.rows[0].password_hash);
    if (!valid) return fail("Current password is incorrect", 401);

    const newHash = await hashPassword(body.newPassword);
    await query("UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2", [newHash, session.user.id]);

    await logAudit(session.user.id, "CHANGE_PASSWORD", "users", session.user.id, req);
    return ok(null, { message: "Password changed" });
  } catch (err) {
    console.error("Password change error:", err);
    return fail("Server error", 500);
  }
}
