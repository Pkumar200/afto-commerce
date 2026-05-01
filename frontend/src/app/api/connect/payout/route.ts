import { getPgPool } from "@/lib/db";
import { stripe } from "@/lib/stripe";

type Body = {
  accountId?: string;
  schedule?: "daily" | "weekly" | "monthly" | string;
};

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as Body | null;
    const accountId = String(body?.accountId || "").trim();
    const schedule = String(body?.schedule || "").trim() as "daily" | "weekly" | "monthly";

    if (!accountId || !schedule) {
      return Response.json({ error: "accountId and schedule are required" }, { status: 400 });
    }
    if (!["daily", "weekly", "monthly"].includes(schedule)) {
      return Response.json({ error: "schedule must be daily | weekly | monthly" }, { status: 400 });
    }

    const acct = await stripe.accounts.retrieve(accountId);
    if (!(acct as any)?.payouts_enabled) {
      return Response.json(
        {
          error: "Payouts are disabled for this connected account",
          details: "Complete account requirements (KYC) in Stripe before enabling payouts.",
        },
        { status: 400 }
      );
    }

    await stripe.accounts.update(accountId, {
      settings: { payouts: { schedule: { interval: schedule } } },
    });

    const pool = getPgPool();
    await pool.query(`UPDATE merchants SET payout_schedule=$1 WHERE stripe_account_id=$2`, [schedule, accountId]);

    return Response.json({ success: true, schedule });
  } catch (err) {
    return Response.json(
      { error: "Failed to update payout schedule", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

