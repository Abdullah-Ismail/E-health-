import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { getStripe, stripeConfigured, getOrCreateCustomer } from "@/lib/stripe";
import { ok, fail } from "@/lib/api";

async function verifyOwnership(customerId: string, paymentMethodId: string) {
  const pm = await getStripe().paymentMethods.retrieve(paymentMethodId);
  return pm.customer === customerId;
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (!stripeConfigured()) return fail("Payments are not configured", 503);

    const customerId = await getOrCreateCustomer(session.user);
    if (!(await verifyOwnership(customerId, params.id))) return fail("Forbidden", 403);

    await getStripe().paymentMethods.detach(params.id);
    await logAudit(session.user.id, "REMOVE_PAYMENT_METHOD", "billing", null, req);
    return ok(null, { message: "Card removed" });
  } catch (err) {
    console.error("Card DELETE error:", err);
    return fail("Could not remove card", 500);
  }
}

// Mark a card as the primary/default payment method
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);
    if (!stripeConfigured()) return fail("Payments are not configured", 503);

    const customerId = await getOrCreateCustomer(session.user);
    if (!(await verifyOwnership(customerId, params.id))) return fail("Forbidden", 403);

    await getStripe().customers.update(customerId, {
      invoice_settings: { default_payment_method: params.id },
    });
    await logAudit(session.user.id, "SET_PRIMARY_PAYMENT_METHOD", "billing", null, req);
    return ok(null, { message: "Primary card updated" });
  } catch (err) {
    console.error("Card PATCH error:", err);
    return fail("Could not update card", 500);
  }
}
