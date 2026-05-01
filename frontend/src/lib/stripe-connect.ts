import { stripe } from "@/lib/stripe";

export function calculatePlatformFee(amountInCents: number): { platformFee: number; merchantAmount: number } {
  const amount = Math.max(0, Math.floor(Number(amountInCents) || 0));

  let pct = 0.2;
  if (amount > 10_000) pct = 0.1;
  else if (amount >= 5_000) pct = 0.15;

  const platformFee = Math.floor(amount * pct);
  const merchantAmount = Math.max(0, amount - platformFee);
  return { platformFee, merchantAmount };
}

export async function createConnectedAccount(email: string, name: string): Promise<string> {
  const acct = await stripe.accounts.create({
    type: "custom",
    country: "CA",
    email,
    capabilities: {
      card_payments: { requested: true },
      transfers: { requested: true },
    },
    business_type: "company",
    business_profile: {
      name,
      // Stripe rejects localhost here; keep it valid for tests/dev.
      url: "https://example.com",
    },
  });

  return acct.id;
}

export async function simulateVerification(
  accountId: string,
  scenario: "success" | "failure" | "restricted"
): Promise<{ status: string; message: string }> {
  if (scenario === "success") {
    // tok_bypassPending is a Stripe test token; we treat it as a simulation marker here.
    return { status: "active", message: "Simulated verification success (tok_bypassPending)" };
  }

  if (scenario === "failure") {
    return { status: "pending", message: "Simulated verification failure (tok_visa_chargeDeclined)" };
  }

  // restricted
  try {
    await stripe.accounts.update(accountId, {
      capabilities: {
        card_payments: { requested: false },
        transfers: { requested: false },
      },
      metadata: { simulated: "restricted" },
    });
  } catch {
    // Best-effort; some fields may not be mutable in all modes.
  }
  return { status: "restricted", message: "Simulated restricted account (requirements/capabilities updated)" };
}

