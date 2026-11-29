import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { verifyPassword, signToken, sessionCookieOptions, SESSION_COOKIE } from "@/lib/auth";
import { rateLimit, resetRateLimit, isRateLimited } from "@/lib/rate-limit";
import { logAudit, getClientIp } from "@/lib/audit";
import { loginSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const [body, err] = await parseBody(req, loginSchema);
    if (err) return err;

    const ip = getClientIp(req) ?? "unknown";
    const limitKey = `login:${ip}`;

    const blocked = isRateLimited(limitKey, MAX_ATTEMPTS);
    if (blocked) {
      return fail(`Too many failed attempts. Try again in ${Math.ceil(blocked.retryAfterSec / 60)} minutes.`, 429);
    }

    const result = await query<{
      id: string; email: string; password_hash: string; role: string; first_name: string;
    }>(
      "SELECT id, email, password_hash, first_name, role FROM users WHERE email = $1",
      [body.email]
    );

    if (!result.rows[0]) {
      rateLimit(limitKey, MAX_ATTEMPTS, WINDOW_MS);
      return fail("No account found with this email address", 401);
    }

    const user = result.rows[0];
    const valid = await verifyPassword(body.password, user.password_hash);
    if (!valid) {
      const attempt = rateLimit(limitKey, MAX_ATTEMPTS, WINDOW_MS);
      const hint = attempt.remaining > 0 ? ` (${attempt.remaining} attempts remaining)` : "";
      return fail(`Incorrect password${hint}`, 401);
    }

    resetRateLimit(limitKey);
    const token = signToken({ userId: user.id, role: user.role }, body.rememberMe);

    await logAudit(user.id, "LOGIN", "auth", user.id, req, { rememberMe: body.rememberMe });

    const response = ok({ id: user.id, firstName: user.first_name, role: user.role }, { message: "Logged in" });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(body.rememberMe));
    return response;
  } catch (err) {
    console.error("Login error:", err);
    return fail("Server error", 500);
  }
}
