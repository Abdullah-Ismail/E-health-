import { NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getSession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";
import { getPatientContext, anthropicConfigured } from "@/lib/patient-context";
import { symptomCheckSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";
import { geminiConfigured, geminiJson, GeminiError } from "@/lib/ai-gemini";
import type { SymptomCheckResult } from "@/types";

export const runtime = "nodejs";

const RESULT_SCHEMA = {
  type: "object",
  properties: {
    possibleConditions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          probability: { type: "number", description: "0 to 1" },
          description: { type: "string" },
        },
        required: ["name", "probability", "description"],
        additionalProperties: false,
      },
    },
    urgencyLevel: { type: "string", enum: ["low", "medium", "high", "emergency"] },
    recommendation: { type: "string" },
    suggestedSpecialist: { type: "string" },
    shouldSeekCare: { type: "boolean" },
  },
  required: ["possibleConditions", "urgencyLevel", "recommendation", "suggestedSpecialist", "shouldSeekCare"],
  additionalProperties: false,
} as const;

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const limit = rateLimit(`assistant:${session.user.id}`, 20, 60 * 60 * 1000);
    if (!limit.ok) return fail(`Assistant rate limit reached. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minutes.`, 429);

    const [body, err] = await parseBody(req, symptomCheckSchema);
    if (err) return err;

    const useGemini = geminiConfigured();
    if (!useGemini && !anthropicConfigured()) return fail("AI assistant is not configured (missing ANTHROPIC_API_KEY or GEMINI_API_KEY)", 503);

    const context = await getPatientContext(session.user);
    const system = `You are a clinical triage assistant for a patient portal. You analyse structured symptom reports and return a triage assessment. You never diagnose definitively — you list POSSIBLE conditions for educational purposes with calibrated probabilities (0–1), pick an urgency level, and recommend the right kind of specialist. Consider the patient's existing conditions, medications, and allergies. Err on the side of caution for red-flag symptoms.\n\nPATIENT CONTEXT:\n${context}`;
    const prompt =
      `Symptom report:\n` +
      `- Location: ${body.location}\n` +
      `- Duration: ${body.duration}\n` +
      `- Severity (1-10): ${body.severity}\n` +
      `- Associated symptoms: ${body.associatedSymptoms.length ? body.associatedSymptoms.join(", ") : "none reported"}\n` +
      `- Relevant history: ${body.history || "none provided"}\n\n` +
      `Return the triage assessment.`;

    if (useGemini) {
      try {
        const result = await geminiJson<SymptomCheckResult>(system, prompt, RESULT_SCHEMA);
        await logAudit(session.user.id, "SYMPTOM_CHECK", "assistant", null, req, { urgency: result.urgencyLevel, provider: "gemini" });
        return ok(result);
      } catch (e) {
        console.error("Symptom check (Gemini) error:", e instanceof Error ? e.message : e);
        const status = e instanceof GeminiError && e.status === 429 ? 429 : 502;
        return fail(status === 429 ? "The symptom checker is busy. Please try again in a minute." : "Symptom checker unavailable", status);
      }
    }

    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

    const response = await client.messages.create({
      model: "claude-opus-4-8",
      max_tokens: 3000,
      thinking: { type: "adaptive" },
      system,
      messages: [{ role: "user", content: prompt }],
      output_config: { format: { type: "json_schema", schema: RESULT_SCHEMA } },
    });

    if (response.stop_reason === "refusal") {
      return fail("The assistant could not assess these symptoms. Please contact your care team directly.", 502);
    }

    const text = response.content.find((b) => b.type === "text")?.text;
    if (!text) return fail("Assistant returned no result", 502);
    const result = JSON.parse(text) as SymptomCheckResult;

    await logAudit(session.user.id, "SYMPTOM_CHECK", "assistant", null, req, { urgency: result.urgencyLevel });
    return ok(result);
  } catch (err) {
    console.error("Symptom check error:", err);
    return fail("Symptom checker unavailable", 500);
  }
}
