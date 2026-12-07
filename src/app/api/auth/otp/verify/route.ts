import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { signToken, sessionCookieOptions, SESSION_COOKIE, PROFILE_COOKIE } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { verifyOtp } from "@/lib/otp";
import { otpVerifySchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";
import { CLOSED_MESSAGE, reactivateAccount } from "@/lib/account";

/** Step 2 for both SMS sign-in and two-step sign-in: check the code, start the session. */
export async function POST(req: NextRequest) {
  try {
    const [body, err] = await parseBody(req, otpVerifySchema);
    if (err) return err;
    const v = await verifyOtp(body.otpId, body.code, ["login", "two_factor"]);
    if (!v.ok) return fail(v.error, 401);

    const u = await query<{ id: string; role: string; first_name: string; account_status: string }>("SELECT id, role, first_name, account_status FROM users WHERE id = $1", [v.userId]);
    const user = u.rows[0];
    if (!user) return fail("Account not found", 404);
    if (user.account_status === "closed") return fail(CLOSED_MESSAGE, 403);
    if (user.account_status === "deactivated") await reactivateAccount(user.id, req);

    const token = signToken({ userId: user.id, role: user.role }, v.rememberMe);
    await logAudit(user.id, "LOGIN", "auth", user.id, req, { method: v.purpose === "login" ? "sms_code" : "password+sms_code", rememberMe: v.rememberMe });
    const res = ok({ id: user.id, firstName: user.first_name, role: user.role }, { message: "Logged in" });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(v.rememberMe));
    res.cookies.delete(PROFILE_COOKIE);
    return res;
  } catch (e) {
    console.error("OTP verify error:", e);
    return fail("Server error", 500);
  }
}
