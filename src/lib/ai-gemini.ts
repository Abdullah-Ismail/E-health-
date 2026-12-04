/**
 * Optional Google Gemini backend for structured (JSON) assistant calls.
 * Used when AI_PROVIDER=gemini and GEMINI_API_KEY is set, e.g. to run the
 * app on a free Google AI Studio key. Uses the public REST API, no SDK.
 */

const API = "https://generativelanguage.googleapis.com/v1beta";

export function geminiConfigured(): boolean {
  return (process.env.AI_PROVIDER || "").toLowerCase() === "gemini" && (process.env.GEMINI_API_KEY || "").trim().length > 0;
}

export function geminiModel(): string {
  return process.env.GEMINI_MODEL || "gemini-2.5-flash";
}

export class GeminiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; details?: { "@type"?: string; retryDelay?: string }[] };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Ask Gemini for a JSON answer that follows `schema` (JSON Schema).
 * Retries briefly on rate limits (429) and overload (503), which the free tier hits often.
 */
export async function geminiJson<T>(system: string, user: string, schema: object, maxRetries = 4): Promise<T> {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema },
  });
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}/models/${encodeURIComponent(geminiModel())}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body,
    });
    const json = (await res.json().catch(() => ({}))) as GeminiResponse;
    if ((res.status === 429 || res.status === 503) && attempt < maxRetries) {
      const hint = json.error?.details?.find((d) => d.retryDelay)?.retryDelay;
      const wait = hint ? Math.ceil(parseFloat(hint) * 1000) : 5000 * 2 ** attempt;
      await sleep(Math.min(wait + 500, 65_000));
      continue;
    }
    if (!res.ok) throw new GeminiError(json.error?.message || `Gemini HTTP ${res.status}`, res.status);
    if (json.promptFeedback?.blockReason) throw new GeminiError(`Gemini blocked the request (${json.promptFeedback.blockReason})`, 502);
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text) throw new GeminiError(`Gemini returned no text (${json.candidates?.[0]?.finishReason ?? "unknown"})`, 502);
    return JSON.parse(text) as T;
  }
}
