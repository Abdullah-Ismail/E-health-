import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ok, fail } from "@/lib/api";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const conversations = await query(
      `SELECT p.partner_id, u.first_name, u.last_name, u.role, u.avatar_url,
              lm.content AS last_message, lm.created_at AS last_message_at, lm.attachment_url,
              (SELECT COUNT(*)::int FROM messages
               WHERE sender_id = p.partner_id AND receiver_id = $1 AND read = FALSE) AS unread_count
       FROM (
         SELECT DISTINCT CASE WHEN sender_id = $1 THEN receiver_id ELSE sender_id END AS partner_id
         FROM messages WHERE sender_id = $1 OR receiver_id = $1
       ) p
       JOIN users u ON u.id = p.partner_id
       JOIN LATERAL (
         SELECT content, created_at, attachment_url FROM messages
         WHERE (sender_id = $1 AND receiver_id = p.partner_id)
            OR (sender_id = p.partner_id AND receiver_id = $1)
         ORDER BY created_at DESC LIMIT 1
       ) lm ON TRUE
       ORDER BY lm.created_at DESC`,
      [session.user.id]
    );

    // Contacts the user can start a conversation with (via appointments)
    const contacts =
      session.user.role === "patient"
        ? await query(
            `SELECT DISTINCT u.id AS partner_id, u.first_name, u.last_name, u.role, d.specialization
             FROM appointments a
             JOIN doctors d ON a.doctor_id = d.id
             JOIN users u ON d.user_id = u.id
             WHERE a.patient_id = $1`,
            [session.user.id]
          )
        : await query(
            `SELECT DISTINCT u.id AS partner_id, u.first_name, u.last_name, u.role, NULL AS specialization
             FROM appointments a
             JOIN doctors d ON a.doctor_id = d.id
             JOIN users u ON a.patient_id = u.id
             WHERE d.user_id = $1`,
            [session.user.id]
          );

    return ok({ conversations: conversations.rows, contacts: contacts.rows });
  } catch (err) {
    console.error("Conversations GET error:", err);
    return fail("Server error", 500);
  }
}
