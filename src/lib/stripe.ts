import Stripe from "stripe";
import { query } from "@/lib/db";
import type { User } from "@/types";

export function stripeConfigured(): boolean {
  const key = process.env.STRIPE_SECRET_KEY || "";
  return key.startsWith("sk_") && !key.includes("your");
}

let cached: Stripe | null = null;
export function getStripe(): Stripe {
  if (!cached) cached = new Stripe(process.env.STRIPE_SECRET_KEY!);
  return cached;
}

/** Find or create the Stripe customer for a user and persist the id. */
export async function getOrCreateCustomer(user: User): Promise<string> {
  if (user.stripeCustomerId) return user.stripeCustomerId;
  const stripe = getStripe();
  const customer = await stripe.customers.create({
    email: user.email,
    name: `${user.firstName} ${user.lastName}`,
    metadata: { ehealthUserId: user.id },
  });
  await query("UPDATE users SET stripe_customer_id = $1 WHERE id = $2", [customer.id, user.id]);
  return customer.id;
}
