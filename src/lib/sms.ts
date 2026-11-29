// Twilio SMS helper. Degrades gracefully to a console log when Twilio
// credentials are absent or still placeholders, so the app works without them.

function twilioConfigured(): boolean {
  const sid = process.env.TWILIO_ACCOUNT_SID || "";
  const token = process.env.TWILIO_AUTH_TOKEN || "";
  const from = process.env.TWILIO_PHONE_NUMBER || "";
  return sid.startsWith("AC") && token.length > 10 && from.startsWith("+") && !sid.includes("your");
}

export async function sendSMS(to: string, body: string): Promise<{ sent: boolean; error?: string }> {
  if (!twilioConfigured()) {
    console.log(`[SMS skipped — Twilio not configured] to=${to}: ${body}`);
    return { sent: false, error: "Twilio not configured" };
  }
  try {
    const twilio = (await import("twilio")).default;
    const client = twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!);
    await client.messages.create({ to, from: process.env.TWILIO_PHONE_NUMBER!, body });
    return { sent: true };
  } catch (err) {
    console.error("SMS send failed:", err);
    return { sent: false, error: err instanceof Error ? err.message : "SMS failed" };
  }
}
