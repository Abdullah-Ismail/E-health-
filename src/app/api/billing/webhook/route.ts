import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getStripe, stripeConfigured } from "@/lib/stripe";
import { createNotification } from "@/lib/notifications";
import { fail, ok } from "@/lib/api";

export const runtime = "nodejs";

// Stripe calls this endpoint directly; auth is the webhook signature, not a session.
export async function POST(req: NextRequest) {
  if (!stripeConfigured()) return fail("Stripe not configured", 503);

  const signature = req.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET || "";
  const payload = await req.text();

  let event;
  try {
    if (!signature || !secret.startsWith("whsec_") || secret.includes("your")) {
      return fail("Webhook signature missing or webhook secret not configured", 400);
    }
    event = getStripe().webhooks.constructEvent(payload, signature, secret);
  } catch (err) {
    console.error("Webhook signature verification failed:", err);
    return fail("Invalid signature", 400);
  }

  try {
    if (event.type === "payment_intent.succeeded") {
      const intent = event.data.object;
      const claimId = intent.metadata?.claimId;
      const patientId = intent.metadata?.patientId;
      if (claimId) {
        await query(
          "UPDATE insurance_claims SET status = 'paid', stripe_payment_id = $1 WHERE id = $2",
          [intent.id, claimId]
        );
        if (patientId) {
          await createNotification(patientId, "billing", "Payment received",
            `Your copayment for claim ${claimId.slice(0, 8).toUpperCase()} was processed successfully.`, { claimId });
        }
      }
    }
    return ok({ received: true });
  } catch (err) {
    console.error("Webhook handling error:", err);
    return fail("Webhook processing failed", 500);
  }
}
