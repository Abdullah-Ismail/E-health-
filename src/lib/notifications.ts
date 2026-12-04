import { query } from "@/lib/db";
import { publishToUser } from "@/lib/sse";

export const NOTIFICATION_TYPES = [
  "appointment_booked", "appointment_confirmed", "appointment_cancelled", "appointment_reminder",
  "lab_result", "prescription", "message", "refill_request", "billing", "system",
] as const;

export type NotificationType =
  | "appointment_booked"
  | "appointment_confirmed"
  | "appointment_cancelled"
  | "appointment_reminder"
  | "appointment_checked_in" // security-relevant: not user-configurable, so not in NOTIFICATION_TYPES
  | "record_access"          // emergency access / privacy events: security-relevant, not user-configurable
  | "lab_result"
  | "prescription"
  | "message"
  | "refill_request"
  | "billing"
  | "system";

/**
 * Insert a notification for a user, honouring their notification preferences.
 * Also pushes it over any open SSE connection so the UI updates immediately.
 * Never throws.
 */
export async function createNotification(
  userId: string,
  type: NotificationType,
  title: string,
  body: string,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  try {
    const pref = await query<{ enabled: boolean }>(
      "SELECT enabled FROM notification_preferences WHERE user_id = $1 AND type = $2",
      [userId, type]
    );
    if (pref.rows[0] && !pref.rows[0].enabled) return; // user opted out of this type

    const inserted = await query(
      `INSERT INTO notifications (user_id, type, title, body, metadata)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [userId, type, title, body, JSON.stringify(metadata)]
    );
    publishToUser(userId, "notification", inserted.rows[0]);
  } catch (err) {
    console.error("createNotification failed:", err);
  }
}
