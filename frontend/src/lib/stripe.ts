import Stripe from "stripe";

declare global {
  // eslint-disable-next-line no-var
  var __stripe: Stripe | undefined;
  // eslint-disable-next-line no-var
  var __stripeKey: string | undefined;
}

function getPlatformStripeKey(): string {
  // Prefer STRIPE_SECRET_KEY (your platform key). STRIPE_PLATFORM_SECRET_KEY is optional and must match.
  const key = process.env.STRIPE_SECRET_KEY || process.env.STRIPE_PLATFORM_SECRET_KEY;
  if (!key) throw new Error("Missing STRIPE_PLATFORM_SECRET_KEY / STRIPE_SECRET_KEY");
  return key;
}

const key = getPlatformStripeKey();
if (global.__stripe && global.__stripeKey && global.__stripeKey !== key) {
  global.__stripe = undefined;
}

export const stripe =
  global.__stripe ??
  new Stripe(key, {
    apiVersion: "2024-04-10" as any,
    typescript: true,
  });

if (!global.__stripe) global.__stripe = stripe;
if (!global.__stripeKey) global.__stripeKey = key;

export function calculatePlatformFee(amountInCents: number): number {
  const amount = Math.max(0, Math.floor(amountInCents || 0));

  let pct = 0.2;
  if (amount > 10_000) pct = 0.1;
  else if (amount >= 5_000) pct = 0.15;

  return Math.floor(amount * pct);
}

export function calculateRevenueShare(amountInCents: number): {
  platformFee: number;
  merchantAmount: number;
  percentage: number;
} {
  const amount = Math.max(0, Math.floor(amountInCents || 0));
  let percentage = 20;
  if (amount > 10_000) percentage = 10;
  else if (amount >= 5_000) percentage = 15;

  const platformFee = Math.floor((amount * percentage) / 100);
  const merchantAmount = Math.max(0, amount - platformFee);
  return { platformFee, merchantAmount, percentage };
}

// Back-compat for any existing imports (avoid breaking other files).
export function getStripe() {
  if (global.__stripe) return global.__stripe;
  global.__stripe = stripe;
  return stripe;
}

