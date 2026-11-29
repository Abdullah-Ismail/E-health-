import { NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";
import { getPatientContext, assistantSystemPrompt, anthropicConfigured } from "@/lib/patient-context";
import { chatSchema } from "@/lib/validation";
import { fail, parseBody } from "@/lib/api";

export const runtime = "nodejs";

const MODEL = "claude-opus-4-8";
const FALLBACK_REPLY =
  "The AI assistant is not configured yet (no Anthropic API key on the server). " +
  "Add ANTHROPIC_API_KEY to .env to enable personalised answers. " +
  "In the meantime, please contact your care team with any questions.";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const limit = rateLimit(`assistant:${session.user.id}`, 20, 60 * 60 * 1000);
    if (!limit.ok) return fail(`Assistant rate limit reached. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minutes.`, 429);

    const [body, err] = await parseBody(req, chatSchema);
    if (err) return err;

    // Persist the user message before answering (6.6)
    await query(
      "INSERT INTO chat_messages (patient_id, role, content) VALUES ($1, 'user', $2)",
      [session.user.id, body.message]
    );
    await logAudit(session.user.id, "ASSISTANT_CHAT", "chat_messages", null, req);

    const encoder = new TextEncoder();

    if (!anthropicConfigured()) {
      // Stream a canned reply so the UI behaves identically without a key
      const readable = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(encoder.encode(FALLBACK_REPLY));
          await query(
            "INSERT INTO chat_messages (patient_id, role, content) VALUES ($1, 'assistant', $2)",
            [session.user.id, FALLBACK_REPLY]
          );
          controller.close();
        },
      });
      return new Response(readable, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" } });
    }

    // Conversation context: last 20 messages including the one just saved
    const history = await query<{ role: "user" | "assistant"; content: string }>(
      `SELECT role, content FROM (
         SELECT role, content, created_at FROM chat_messages
         WHERE patient_id = $1 ORDER BY created_at DESC LIMIT 20
       ) sub ORDER BY created_at ASC`,
      [session.user.id]
    );

    const context = await getPatientContext(session.user);
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 2048,
      system: assistantSystemPrompt(context),
      messages: history.rows.map((m) => ({ role: m.role, content: m.content })),
    });

    const patientId = session.user.id;
    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        let full = "";
        try {
          for await (const event of stream) {
            if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
              full += event.delta.text;
              controller.enqueue(encoder.encode(event.delta.text));
            }
          }
          if (full) {
            await query(
              "INSERT INTO chat_messages (patient_id, role, content) VALUES ($1, 'assistant', $2)",
              [patientId, full]
            );
          }
          controller.close();
        } catch (streamErr) {
          console.error("Assistant stream error:", streamErr);
          try {
            controller.enqueue(encoder.encode("\n\n[The assistant was interrupted — please try again.]"));
            controller.close();
          } catch { /* already closed */ }
        }
      },
    });

    return new Response(readable, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache", "X-Accel-Buffering": "no" },
    });
  } catch (err) {
    console.error("Assistant error:", err);
    return fail("Assistant unavailable", 500);
  }
}
