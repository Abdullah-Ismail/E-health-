// One-time SMS codes for signing in by phone and for two-step sign-in.
// Codes are 6 digits, valid 5 minutes, 5 tries, one new code a minute per account.
// Only an HMAC of the code is stored.
import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { query } from "@/lib/db";
import { sendSMS, smsIsDevStub } from "@/lib/sms";

export const OTP_TTL_MIN = 5;
export const OTP_MAX_ATTEMPTS = 5;
const RESEND_SEC = 60;

function hashCode(otpId: string, code: string) {
  return createHmac("sha256", process.env.JWT_SECRET || "dev").update(`${otpId}:${code}`).digest("hex");
}

export function maskPhone(phone: string) {
  const d = phone.replace(/\s/g, "");
  return d.length > 6 ? `${d.slice(0, 4)} ••• ${d.slice(-3)}` : "•••";
}

export type OtpPurpose = "login" | "two_factor" | "unlock" | "account";

export type IssueResult =
  | { ok: true; otpId: string; maskedPhone: string; expiresInSec: number; devCode?: string }
  | { ok: false; error: string; status: number };

export async function issueOtp(user: { id: string; phone: string }, purpose: OtpPurpose, rememberMe = false): Promise<IssueResult> {
  const recent = await query<{ wait: number }>(
    `SELECT CEIL(EXTRACT(EPOCH FROM (created_at + ($2 || ' seconds')::interval - NOW())))::int AS wait
     FROM otp_codes WHERE user_id = $1 AND created_at > NOW() - ($2 || ' seconds')::interval
     ORDER BY created_at DESC LIMIT 1`,
    [user.id, String(RESEND_SEC)]
  );
  if (recent.rows[0]) return { ok: false, error: `Please wait ${recent.rows[0].wait} seconds before asking for a new code.`, status: 429 };

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  // Insert first to get the id, then store the hash bound to that id
  const ins = await query<{ id: string }>(
    `INSERT INTO otp_codes (user_id, purpose, code_hash, remember_me, expires_at)
     VALUES ($1, $2, 'pending', $3, NOW() + ($4 || ' minutes')::interval) RETURNING id`,
    [user.id, purpose, rememberMe, String(OTP_TTL_MIN)]
  );
  const otpId = ins.rows[0].id;
  await query("UPDATE otp_codes SET code_hash = $1 WHERE id = $2", [hashCode(otpId, code), otpId]);
  // Older unused codes for the same purpose stop working
  await query("UPDATE otp_codes SET used_at = NOW() WHERE user_id = $1 AND purpose = $2 AND id != $3 AND used_at IS NULL", [user.id, purpose, otpId]);

  const what = purpose === "unlock" ? " to open a protected section" : purpose === "account" ? " to change your account" : "";
  const sms = await sendSMS(user.phone, `Your eHealth code${what} is ${code}. It expires in ${OTP_TTL_MIN} minutes. Never share it with anyone, including staff.`);
  const dev = smsIsDevStub() && process.env.NODE_ENV !== "production";
  if (!sms.sent && !dev) return { ok: false, error: "We couldn't send the SMS. Try again in a minute.", status: 502 };
  return { ok: true, otpId, maskedPhone: maskPhone(user.phone), expiresInSec: OTP_TTL_MIN * 60, ...(dev ? { devCode: code } : {}) };
}

export type VerifyResult =
  | { ok: true; userId: string; purpose: OtpPurpose; rememberMe: boolean }
  | { ok: false; error: string };

/** Check a code. With `expect`, a code issued for another purpose is refused without using a try. */
export async function verifyOtp(otpId: string, code: string, expect?: OtpPurpose[]): Promise<VerifyResult> {
  const r = await query<{ id: string; user_id: string; purpose: OtpPurpose; code_hash: string; attempts: number; remember_me: boolean; expired: boolean; used_at: string | null }>(
    `SELECT id, user_id, purpose, code_hash, attempts, remember_me, (expires_at < NOW()) AS expired, used_at FROM otp_codes WHERE id = $1`,
    [otpId]
  );
  const row = r.rows[0];
  if (!row || row.used_at || (expect && !expect.includes(row.purpose))) return { ok: false, error: "This code is no longer valid. Ask for a new one." };
  if (row.expired) return { ok: false, error: "This code has expired. Ask for a new one." };
  if (row.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, error: "Too many wrong codes. Ask for a new one." };

  const a = Buffer.from(hashCode(row.id, code.trim()));
  const b = Buffer.from(row.code_hash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await query("UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1", [row.id]);
    const left = OTP_MAX_ATTEMPTS - row.attempts - 1;
    return { ok: false, error: left > 0 ? `Wrong code (${left} tr${left === 1 ? "y" : "ies"} left)` : "Too many wrong codes. Ask for a new one." };
  }
  await query("UPDATE otp_codes SET used_at = NOW() WHERE id = $1", [row.id]);
  return { ok: true, userId: row.user_id, purpose: row.purpose, rememberMe: row.remember_me };
}

/** Normalise an Iraqi mobile number to +9647XXXXXXXXX (accepts 07…, 9647…, +9647…). */
export function normaliseIraqiMobile(v: string): string | null {
  const d = v.replace(/[\s-]/g, "");
  const m = d.match(/^(?:\+?964|0)(7\d{9})$/);
  return m ? `+964${m[1]}` : null;
}

