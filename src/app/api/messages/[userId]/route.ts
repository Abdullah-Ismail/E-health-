import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { publishToUser } from "@/lib/sse";
import { messageCreateSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";
import type { AuthSession } from "@/types";

/** Users may only message each other when an appointment links them (or admin). */
async function canMessage(session: AuthSession, partnerId: string): Promise<boolean> {
  if (session.user.role === "admin") return true;
  const result = await query(
    `SELECT 1 FROM appointments a
     JOIN doctors d ON d.id = a.doctor_id
     WHERE (a.patient_id = $1 AND d.user_id = $2)
        OR (a.patient_id = $2 AND d.user_id = $1)
     LIMIT 1`,
    [session.user.id, partnerId]
  );
  return result.rows.length > 0;
}

export async function GET(req: NextRequest, { params }: { params: { userId: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (!(await canMessage(session, params.userId))) return fail("Forbidden", 403);

    const messages = await query(
      `SELECT * FROM messages
       WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)
       ORDER BY created_at ASC`,
      [session.user.id, params.userId]
    );

    await query(
      "UPDATE messages SET read = TRUE WHERE sender_id = $1 AND receiver_id = $2 AND read = FALSE",
      [params.userId, session.user.id]
    );

    return ok(messages.rows);
  } catch (err) {
    console.error("Messages GET error:", err);
    return fail("Server error", 500);
  }
}

export async function POST(req: NextRequest, { params }: { params: { userId: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (params.userId === session.user.id) return fail("You cannot message yourself", 400);
    if (!(await canMessage(session, params.userId))) return fail("Forbidden", 403);

    const partner = await query("SELECT id FROM users WHERE id = $1", [params.userId]);
    if (!partner.rows[0]) return fail("Recipient not found", 404);

    const [body, err] = await parseBody(req, messageCreateSchema);
    if (err) return err;

    const inserted = await query(
      `INSERT INTO messages (sender_id, receiver_id, content, attachment_url)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [session.user.id, params.userId, body.content, body.attachmentUrl || null]
    );
    const message = inserted.rows[0];

    // Real-time push + notification for the receiver
    publishToUser(params.userId, "message", message);
    await createNotification(
      params.userId,
      "message",
      "New message",
      `${session.user.firstName} ${session.user.lastName}: ${body.content ? body.content.slice(0, 80) : "Sent an attachment"}`,
      { senderId: session.user.id }
    );

    await logAudit(session.user.id, "SEND_MESSAGE", "messages", message.id as string, req);
    return ok(message, { status: 201 });
  } catch (err) {
    console.error("Messages POST error:", err);
    return fail("Server error", 500);
  }
}
