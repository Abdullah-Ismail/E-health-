import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { getStripe, stripeConfigured, getOrCreateCustomer } from "@/lib/stripe";
import { paySchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (!stripeConfigured()) return fail("Payments are not configured (missing STRIPE_SECRET_KEY)", 503);

    const [body, err] = await parseBody(req, paySchema);
    if (err) return err;

    const claim = await query<{ id: string; patient_id: string; status: string; copay: string; amount: string; covered_amount: string; currency: string }>(
      "SELECT id, patient_id, status, copay, amount, covered_amount, currency FROM insurance_claims WHERE id = $1",
      [body.claimId]
    );
    if (!claim.rows[0]) return fail("Claim not found", 404);
    if (claim.rows[0].patient_id !== session.user.id) return fail("Forbidden", 403);
    if (claim.rows[0].status === "paid") return fail("This claim is already paid", 400);
    if (claim.rows[0].status === "rejected") return fail("Rejected claims cannot be paid", 400);

    const copay = parseFloat(claim.rows[0].copay) ||
      Math.max(0, parseFloat(claim.rows[0].amount) - parseFloat(claim.rows[0].covered_amount));
    if (copay <= 0) return fail("There is no copay due on this claim", 400);

    const stripe = getStripe();
    const customerId = await getOrCreateCustomer(session.user);
    const intent = await stripe.paymentIntents.create({
      amount: Math.round(copay * 100), // smallest currency unit
      currency: (claim.rows[0].currency || "USD").toLowerCase(),
      customer: customerId,
      metadata: { claimId: claim.rows[0].id, patientId: session.user.id },
      automatic_payment_methods: { enabled: true },
    });

    await logAudit(session.user.id, "START_PAYMENT", "insurance_claims", claim.rows[0].id, req, { amount: copay });
    return ok({ clientSecret: intent.client_secret, amount: copay, currency: claim.rows[0].currency || "USD" });
  } catch (err) {
    console.error("Pay error:", err);
    return fail("Payment could not be started", 500);
  }
}
