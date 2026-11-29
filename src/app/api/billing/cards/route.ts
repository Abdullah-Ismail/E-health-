import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { getStripe, stripeConfigured, getOrCreateCustomer } from "@/lib/stripe";
import { attachCardSchema } from "@/lib/validation";
import { ok, fail, parseBody } from "@/lib/api";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (!stripeConfigured()) return fail("Payments are not configured (missing STRIPE_SECRET_KEY)", 503);

    const stripe = getStripe();
    const customerId = await getOrCreateCustomer(session.user);
    const [methods, customer] = await Promise.all([
      stripe.paymentMethods.list({ customer: customerId, type: "card" }),
      stripe.customers.retrieve(customerId),
    ]);
    const defaultPm = !customer.deleted ? (customer.invoice_settings?.default_payment_method as string | null) : null;

    return ok(
      methods.data.map((pm) => ({
        id: pm.id,
        brand: pm.card?.brand,
        last4: pm.card?.last4,
        expMonth: pm.card?.exp_month,
        expYear: pm.card?.exp_year,
        isPrimary: pm.id === defaultPm,
      }))
    );
  } catch (err) {
    console.error("Cards GET error:", err);
    return fail("Could not load payment methods", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (!stripeConfigured()) return fail("Payments are not configured (missing STRIPE_SECRET_KEY)", 503);

    const [body, err] = await parseBody(req, attachCardSchema);
    if (err) return err;

    const stripe = getStripe();
    const customerId = await getOrCreateCustomer(session.user);
    const pm = await stripe.paymentMethods.attach(body.paymentMethodId, { customer: customerId });

    // First card automatically becomes the primary payment method
    const existing = await stripe.paymentMethods.list({ customer: customerId, type: "card" });
    if (existing.data.length === 1) {
      await stripe.customers.update(customerId, {
        invoice_settings: { default_payment_method: pm.id },
      });
    }

    await logAudit(session.user.id, "ADD_PAYMENT_METHOD", "billing", null, req);
    return ok({ id: pm.id, brand: pm.card?.brand, last4: pm.card?.last4 }, { status: 201, message: "Card added" });
  } catch (err) {
    console.error("Cards POST error:", err);
    return fail("Could not add card", 500);
  }
}
