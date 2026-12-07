import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp, logAudit } from "@/lib/audit";
import { issueOtp, normaliseIraqiMobile } from "@/lib/otp";
import { otpRequestSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";
import { CLOSED_MESSAGE } from "@/lib/account";

/**
 * Sign in with an SMS code, step 1: the patient types their national ID or
 * mobile number and we send a 6-digit code to the phone on file.
 * In development (SMS_PROVIDER=console) the code is returned as devCode.
 */
export async function POST(req: NextRequest) {
  try {
    const [body, err] = await parseBody(req, otpRequestSchema);
    if (err) return err;
    const limit = rateLimit(`otp-request:${getClientIp(req) ?? "unknown"}`, 10, 15 * 60 * 1000);
    if (!limit.ok) return fail(`Too many requests. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minutes.`, 429);

    const id = body.identifier.replace(/\s/g, "");
    const phone = normaliseIraqiMobile(id);
    const r = /^\d{12}$/.test(id)
      ? await query<{ id: string; phone: string; account_status: string }>("SELECT id, phone, account_status FROM users WHERE national_id = $1", [id])
      : phone
        ? await query<{ id: string; phone: string; account_status: string }>("SELECT id, phone, account_status FROM users WHERE phone = $1", [phone])
        : null;
    if (!r) return fail("Enter your 12-digit national ID or your mobile number (07…)", 400, { identifier: "Not a national ID or Iraqi mobile number" });
    const user = r.rows[0];
    if (!user) return fail("No account found with this national ID or mobile number", 404);
    if (user.account_status === "closed") return fail(CLOSED_MESSAGE, 403);

    const otp = await issueOtp(user, "login", body.rememberMe);
    if (!otp.ok) return fail(otp.error, otp.status);
    await logAudit(user.id, "OTP_SENT", "auth", user.id, req, { purpose: "login" });
    return ok({ otpId: otp.otpId, maskedPhone: otp.maskedPhone, expiresInSec: otp.expiresInSec, devCode: otp.devCode }, { message: "Code sent" });
  } catch (e) {
    console.error("OTP request error:", e);
    return fail("Server error", 500);
  }
}
