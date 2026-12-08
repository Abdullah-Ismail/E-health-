import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession, signToken, sessionCookieOptions, SESSION_COOKIE } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";

/** Log out from all devices: every other session ends; this browser gets a fresh one. */
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    const userId = session.actingAs?.guardianId ?? session.user.id;
    const r = await query<{ role: string }>("UPDATE users SET sessions_valid_after = date_trunc('second', NOW()) WHERE id = $1 RETURNING role", [userId]);
    await logAudit(userId, "LOGOUT_ALL_DEVICES", "auth", userId, req, { patientId: userId });
    const res = ok({ done: true }, { message: "Signed out on all other devices" });
    res.cookies.set(SESSION_COOKIE, signToken({ userId, role: r.rows[0].role }), sessionCookieOptions());
    return res;
  } catch (e) {
    console.error("Logout all error:", e);
    return fail("Server error", 500);
  }
}
