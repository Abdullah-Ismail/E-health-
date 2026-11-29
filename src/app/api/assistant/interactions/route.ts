import { NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";
import { anthropicConfigured } from "@/lib/patient-context";
import { ok, fail } from "@/lib/api";

export const runtime = "nodejs";

const RESULT_SCHEMA = {
  type: "object",
  properties: {
    interactions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          medications: { type: "array", items: { type: "string" } },
          severity: { type: "string", enum: ["low", "moderate", "high"] },
          description: { type: "string" },
          watchFor: { type: "string" },
        },
        required: ["medications", "severity", "description", "watchFor"],
        additionalProperties: false,
      },
    },
    summary: { type: "string" },
  },
  required: ["interactions", "summary"],
  additionalProperties: false,
} as const;

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const limit = rateLimit(`assistant:${session.user.id}`, 20, 60 * 60 * 1000);
    if (!limit.ok) return fail(`Assistant rate limit reached. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minutes.`, 429);

    const meds = await query<{ name: string; dosage: string }>(
      "SELECT name, dosage FROM medications WHERE patient_id = $1 AND status = 'active'",
      [session.user.id]
    );
    if (meds.rows.length < 2) {
      return ok({ interactions: [], summary: "You need at least two active medications to check for interactions. No interactions to report." });
    }

    if (!anthropicConfigured()) return fail("AI assistant is not configured (missing ANTHROPIC_API_KEY)", 503);

    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const medList = meds.rows.map((m) => `${m.name} ${m.dosage}`).join("; ");

    const response = await client.messages.create({
      model: "claude-opus-4-8",
      max_tokens: 2500,
      thinking: { type: "adaptive" },
      system:
        "You are a clinical pharmacology assistant. Given a list of a patient's active medications, identify KNOWN, clinically documented drug–drug interactions between them. " +
        "Only report interactions that are well established in the literature. For each: the medications involved, severity (low/moderate/high), what the interaction does, and what symptoms to watch for. " +
        "If there are none, return an empty list. The summary should be 1–3 patient-friendly sentences and remind them to confirm with their pharmacist.",
      messages: [{ role: "user", content: `Active medications: ${medList}` }],
      output_config: { format: { type: "json_schema", schema: RESULT_SCHEMA } },
    });

    if (response.stop_reason === "refusal") {
      return fail("The assistant could not check these medications. Please ask your pharmacist.", 502);
    }

    const text = response.content.find((b) => b.type === "text")?.text;
    if (!text) return fail("Assistant returned no result", 502);

    await logAudit(session.user.id, "CHECK_INTERACTIONS", "assistant", null, req);
    return ok(JSON.parse(text));
  } catch (err) {
    console.error("Interactions check error:", err);
    return fail("Interaction checker unavailable", 500);
  }
}
