// SMS sending with a pluggable provider, chosen by SMS_PROVIDER:
//
//   console (default)  print the message to the server log. For development and demos.
//   twilio             Twilio (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_PHONE_NUMBER)
//   http               any HTTP SMS gateway, e.g. an Iraqi operator or aggregator:
//                      POST SMS_HTTP_URL with JSON { to, message, sender } and
//                      "Authorization: Bearer SMS_HTTP_TOKEN"
//
// If SMS_PROVIDER is unset, Twilio is used when its credentials look real,
// otherwise the console provider. Never throws.

export type SmsProviderName = "console" | "twilio" | "http";

function twilioConfigured(): boolean {
  const sid = process.env.TWILIO_ACCOUNT_SID || "";
  const token = process.env.TWILIO_AUTH_TOKEN || "";
  const from = process.env.TWILIO_PHONE_NUMBER || "";
  return sid.startsWith("AC") && token.length > 10 && from.startsWith("+") && !sid.includes("your");
}

export function smsProvider(): SmsProviderName {
  const p = (process.env.SMS_PROVIDER || "").toLowerCase();
  if (p === "console" || p === "twilio" || p === "http") return p;
  return twilioConfigured() ? "twilio" : "console";
}

/** True when codes are only printed to the log (development / demo). */
export function smsIsDevStub(): boolean {
  return smsProvider() === "console";
}

export async function sendSMS(to: string, body: string): Promise<{ sent: boolean; provider: SmsProviderName; error?: string }> {
  const provider = smsProvider();
  try {
    if (provider === "console") {
      console.log(`[SMS dev stub] to=${to}: ${body}`);
      return { sent: false, provider, error: "SMS provider is the development console" };
    }
    if (provider === "twilio") {
      if (!twilioConfigured()) return { sent: false, provider, error: "Twilio not configured" };
      const twilio = (await import("twilio")).default;
      const client = twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!);
      await client.messages.create({ to, from: process.env.TWILIO_PHONE_NUMBER!, body });
      return { sent: true, provider };
    }
    const url = process.env.SMS_HTTP_URL;
    if (!url) return { sent: false, provider, error: "SMS_HTTP_URL not set" };
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(process.env.SMS_HTTP_TOKEN ? { Authorization: `Bearer ${process.env.SMS_HTTP_TOKEN}` } : {}) },
      body: JSON.stringify({ to, message: body, sender: process.env.SMS_SENDER_ID || "eHealth" }),
    });
    if (!res.ok) return { sent: false, provider, error: `Gateway answered ${res.status}` };
    return { sent: true, provider };
  } catch (err) {
    console.error("SMS send failed:", err);
    return { sent: false, provider, error: err instanceof Error ? err.message : "SMS failed" };
  }
}
