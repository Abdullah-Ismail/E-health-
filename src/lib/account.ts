// Deactivating and closing a patient account (e-Nabız "Profili Dondur" / "Profili Kapat").
//
//   deactivated  nobody can open the record (only emergency access) and shared links stop
//                working. Signing in again with an SMS code turns the account back on.
//   closed       the same, and sign-in is refused. Hospitals keep adding results, because
//                the national record cannot be deleted. Only a registration desk can reopen
//                it, after checking the patient's ID card.
import { query } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";

export type AccountStatus = "active" | "deactivated" | "closed";

export const CLOSED_MESSAGE =
  "This account is closed. To open it again, visit the registration desk of any hospital or health centre with your national ID card.";

export async function getAccountStatus(userId: string): Promise<AccountStatus> {
  const r = await query<{ account_status: AccountStatus }>("SELECT account_status FROM users WHERE id = $1", [userId]);
  return r.rows[0]?.account_status ?? "active";
}

export async function setAccountStatus(userId: string, status: AccountStatus, actorId: string, req?: Request, meta: Record<string, unknown> = {}) {
  await query("UPDATE users SET account_status = $1, account_status_changed_at = NOW(), updated_at = NOW() WHERE id = $2", [status, userId]);
  // Closing ends every share; deactivating only pauses them (they are checked against the status)
  if (status === "closed") await query("UPDATE record_shares SET revoked_at = NOW() WHERE patient_id = $1 AND revoked_at IS NULL", [userId]);
  const action = status === "active" ? "REACTIVATE_ACCOUNT" : status === "deactivated" ? "DEACTIVATE_ACCOUNT" : "CLOSE_ACCOUNT";
  await logAudit(actorId, action, "users", userId, req, { patientId: userId, ...meta });
}

export async function reactivateAccount(userId: string, req?: Request) {
  await setAccountStatus(userId, "active", userId, req, { method: "sms_code" });
  await createNotification(userId, "record_access", "Your account is active again",
    "You signed in with a code sent to your phone, so your account was turned back on. Doctors can open your record again according to your privacy settings.");
}
