import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { verifyPassword, signToken, sessionCookieOptions, SESSION_COOKIE, PROFILE_COOKIE } from "@/lib/auth";
import { rateLimit, resetRateLimit, isRateLimited } from "@/lib/rate-limit";
import { logAudit, getClientIp } from "@/lib/audit";
import { loginSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";
import { issueOtp } from "@/lib/otp";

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
      id: string; email: string; password_hash: string; role: string; first_name: string; phone: string; two_factor_enabled: boolean;
    }>(
      `SELECT id, email, password_hash, first_name, role, phone, two_factor_enabled FROM users WHERE ${/^\d{12}$/.test(body.email) ? "national_id" : "email"} = $1`,
      [body.email]
    );

    if (!result.rows[0]) {
      rateLimit(limitKey, MAX_ATTEMPTS, WINDOW_MS);
      return fail("No account found with this email address or national ID", 401);
    }

    const user = result.rows[0];
    const valid = await verifyPassword(body.password, user.password_hash);
    if (!valid) {
      const attempt = rateLimit(limitKey, MAX_ATTEMPTS, WINDOW_MS);
      const hint = attempt.remaining > 0 ? ` (${attempt.remaining} attempts remaining)` : "";
      return fail(`Incorrect password${hint}`, 401);
    }

    resetRateLimit(limitKey);

    // Two-step sign-in: the password is right, now a code goes to the phone on file
    if (user.two_factor_enabled) {
      const otp = await issueOtp({ id: user.id, phone: user.phone }, "two_factor", body.rememberMe);
      if (!otp.ok) return fail(otp.error, otp.status);
      return ok({ twoFactorRequired: true, otpId: otp.otpId, maskedPhone: otp.maskedPhone, expiresInSec: otp.expiresInSec, devCode: otp.devCode },
        { message: "Enter the code we sent to your phone" });
    }

    const token = signToken({ userId: user.id, role: user.role }, body.rememberMe);

    await logAudit(user.id, "LOGIN", "auth", user.id, req, { rememberMe: body.rememberMe });

    const response = ok({ id: user.id, firstName: user.first_name, role: user.role }, { message: "Logged in" });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(body.rememberMe));
    response.cookies.delete(PROFILE_COOKIE); // a fresh sign-in starts on your own record
    return response;
  } catch (err) {
    console.error("Login error:", err);
    return fail("Server error", 500);
  }
}
