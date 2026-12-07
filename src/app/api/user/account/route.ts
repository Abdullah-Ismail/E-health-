import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { getSession, SESSION_COOKIE, PROFILE_COOKIE } from "@/lib/auth";
import { issueOtp, verifyOtp } from "@/lib/otp";
import { setAccountStatus } from "@/lib/account";
import { UNLOCK_COOKIE } from "@/lib/section-lock";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.union([
  z.object({ step: z.literal("request") }),
  z.object({
    step: z.literal("confirm"), action: z.enum(["deactivate", "close"]),
    otpId: z.string().uuid(), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
  }),
]);

/**
 * Deactivate or close my own account. Step "request" sends an SMS code; step "confirm"
 * checks it and signs me out everywhere. Only patients, and only for their own account
 * (not while a parent is viewing a child's record).
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (session.user.role !== "patient") return fail("Staff accounts are managed by their facility", 403);
    if (session.actingAs) return fail("Switch back to your own record first", 403);
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const me = session.user;

    if (body.step === "request") {
      if (!me.phone) return fail("There is no mobile number on your record.", 400);
      const otp = await issueOtp({ id: me.id, phone: me.phone }, "account");
      if (!otp.ok) return fail(otp.error, otp.status);
      return ok({ otpId: otp.otpId, maskedPhone: otp.maskedPhone, expiresInSec: otp.expiresInSec, devCode: otp.devCode }, { message: "Code sent" });
    }

    const v = await verifyOtp(body.otpId, body.code, ["account"]);
    if (!v.ok) return fail(v.error, 401);
    if (v.userId !== me.id) return fail("This code was sent to someone else", 403);
    await setAccountStatus(me.id, body.action === "close" ? "closed" : "deactivated", me.id, req);
    await query("UPDATE users SET sessions_valid_after = date_trunc('second', NOW()) WHERE id = $1", [me.id]);
    const res = ok({ status: body.action === "close" ? "closed" : "deactivated" },
      { message: body.action === "close" ? "Your account is closed." : "Your account is deactivated. Sign in with an SMS code to turn it back on." });
    res.cookies.delete(SESSION_COOKIE);
    res.cookies.delete(PROFILE_COOKIE);
    res.cookies.delete(UNLOCK_COOKIE);
    return res;
  } catch (e) {
    console.error("Account status error:", e);
    return fail("Server error", 500);
  }
}
