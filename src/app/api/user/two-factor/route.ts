import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { getSession, verifyPassword } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.object({ enabled: z.boolean(), password: z.string().min(1, "Enter your password").max(128) });

export async function GET() {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);
  const r = await query<{ two_factor_enabled: boolean }>("SELECT two_factor_enabled FROM users WHERE id = $1", [session.user.id]);
  return ok({ enabled: !!r.rows[0]?.two_factor_enabled });
}

/** Turn two-step sign-in (password + SMS code) on or off. Needs the current password. */
export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.actingAs) return fail("Switch back to your own record to change sign-in settings", 403);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const r = await query<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [session.user.id]);
    if (!r.rows[0] || !(await verifyPassword(body.password, r.rows[0].password_hash))) return fail("Incorrect password", 401, { password: "Incorrect password" });
    await query("UPDATE users SET two_factor_enabled = $1, updated_at = NOW() WHERE id = $2", [body.enabled, session.user.id]);
    await logAudit(session.user.id, body.enabled ? "ENABLE_TWO_FACTOR" : "DISABLE_TWO_FACTOR", "users", session.user.id, req);
    return ok({ enabled: body.enabled }, { message: body.enabled ? "Two-step sign-in is on" : "Two-step sign-in is off" });
  } catch (e) {
    console.error("Two-factor error:", e);
    return fail("Server error", 500);
  }
}
