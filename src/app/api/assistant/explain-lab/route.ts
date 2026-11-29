import { NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getSession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";
import { getPatientContext, anthropicConfigured } from "@/lib/patient-context";
import { explainLabSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const limit = rateLimit(`assistant:${session.user.id}`, 20, 60 * 60 * 1000);
    if (!limit.ok) return fail(`Assistant rate limit reached. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minutes.`, 429);

    const [body, err] = await parseBody(req, explainLabSchema);
    if (err) return err;

    if (!anthropicConfigured()) return fail("AI assistant is not configured (missing ANTHROPIC_API_KEY)", 503);

    const context = await getPatientContext(session.user);
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

    const response = await client.messages.create({
      model: "claude-opus-4-8",
      max_tokens: 1000,
      system:
        `You explain lab results to patients in plain, reassuring but honest language. ` +
        `Cover: (1) what the test measures, (2) what this specific value means given the reference range, ` +
        `(3) whether it is concerning in the context of the patient's conditions, and (4) what to discuss with their doctor. ` +
        `Keep it under 200 words, no markdown headings. Never diagnose or prescribe.\n\nPATIENT CONTEXT:\n${context}`,
      messages: [
        {
          role: "user",
          content: `Explain this lab result: ${body.testName} = ${body.value} ${body.unit || ""} (reference range: ${body.referenceRange || "not given"}, flagged: ${body.status || "unflagged"}).`,
        },
      ],
    });

    const text = response.content.find((b) => b.type === "text")?.text;
    if (!text) return fail("Assistant returned no explanation", 502);

    await logAudit(session.user.id, "EXPLAIN_LAB", "assistant", null, req, { test: body.testName });
    return ok({ explanation: text });
  } catch (err) {
    console.error("Explain-lab error:", err);
    return fail("Explanation unavailable", 500);
  }
}
