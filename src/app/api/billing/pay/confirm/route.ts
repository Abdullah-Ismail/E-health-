import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { getStripe, stripeConfigured } from "@/lib/stripe";
import { ok, fail, parseBody } from "@/lib/api";

const confirmSchema = z.object({
  claimId: z.string().uuid(),
  paymentIntentId: z.string().min(1),
});

/**
 * Client-side fallback for local development where Stripe webhooks can't
 * reach the server: verifies the PaymentIntent with Stripe before marking paid.
 * In production the webhook performs the same update authoritatively.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (!stripeConfigured()) return fail("Payments are not configured", 503);

    const [body, err] = await parseBody(req, confirmSchema);
    if (err) return err;

    const intent = await getStripe().paymentIntents.retrieve(body.paymentIntentId);
    if (intent.status !== "succeeded") return fail("Payment has not succeeded", 400);
    if (intent.metadata.claimId !== body.claimId || intent.metadata.patientId !== session.user.id) {
      return fail("Payment does not match this claim", 400);
    }

    const updated = await query(
      `UPDATE insurance_claims SET status = 'paid', stripe_payment_id = $1
       WHERE id = $2 AND patient_id = $3 RETURNING *`,
      [intent.id, body.claimId, session.user.id]
    );
    if (!updated.rows[0]) return fail("Claim not found", 404);

    await createNotification(session.user.id, "billing", "Payment received",
      `Your copayment for claim ${body.claimId.slice(0, 8).toUpperCase()} was processed successfully.`, { claimId: body.claimId });
    await logAudit(session.user.id, "PAYMENT_CONFIRMED", "insurance_claims", body.claimId, req);
    return ok(updated.rows[0], { message: "Payment recorded" });
  } catch (err) {
    console.error("Pay confirm error:", err);
    return fail("Could not confirm payment", 500);
  }
}
