import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requirePatient } from "@/lib/patient-guard";
import { issueOtp, verifyOtp } from "@/lib/otp";
import { signUnlock, unlockHolderId, UNLOCK_COOKIE, UNLOCK_MINUTES } from "@/lib/section-lock";
import { logAudit } from "@/lib/audit";
import { ok, fail, parseBody } from "@/lib/api";

const schema = z.union([
  z.object({ step: z.literal("request") }),
  z.object({ step: z.literal("verify"), otpId: z.string().uuid(), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") }),
]);

/**
 * Open my protected sections: step "request" sends an SMS code to the phone of the person
 * signed in, step "verify" checks it and unlocks the sections in this browser for 15 minutes.
 */
export async function POST(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const holder = unlockHolderId(session);

    if (body.step === "request") {
      const u = await query<{ id: string; phone: string }>("SELECT id, phone FROM users WHERE id = $1", [holder]);
      if (!u.rows[0]?.phone) return fail("There is no mobile number on your record. Add one in Settings first.", 400);
      const otp = await issueOtp(u.rows[0], "unlock");
      if (!otp.ok) return fail(otp.error, otp.status);
      return ok({ otpId: otp.otpId, maskedPhone: otp.maskedPhone, expiresInSec: otp.expiresInSec, devCode: otp.devCode }, { message: "Code sent" });
    }

    const v = await verifyOtp(body.otpId, body.code, ["unlock"]);
    if (!v.ok) return fail(v.error, 401);
    if (v.userId !== holder) return fail("This code was sent to someone else", 403);
    await logAudit(holder, "UNLOCK_PROTECTED_SECTIONS", "users", session.user.id, req, { patientId: session.user.id });
    const res = ok({ unlockedForMin: UNLOCK_MINUTES }, { message: "Unlocked" });
    res.cookies.set(UNLOCK_COOKIE, signUnlock(session), {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: UNLOCK_MINUTES * 60, path: "/",
    });
    return res;
  } catch (e) {
    console.error("Unlock error:", e);
    return fail("Server error", 500);
  }
}

/** Lock the sections again now. */
export async function DELETE() {
  const res = ok({ locked: true });
  res.cookies.delete(UNLOCK_COOKIE);
  return res;
}
