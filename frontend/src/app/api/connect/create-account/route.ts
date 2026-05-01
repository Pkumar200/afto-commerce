import { getPgPool } from "@/lib/db";
import { stripe } from "@/lib/stripe";

type CreateAccountBody = {
  email?: string;
  name?: string;
};

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as CreateAccountBody | null;
    const email = String(body?.email || "").trim();
    const name = String(body?.name || "").trim();
    if (!name || !email) {
      return Response.json({ error: "name and email are required" }, { status: 400 });
    }

    const account = await stripe.accounts.create({
      type: "custom",
      country: "CA",
      email,
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      business_type: "company",
      tos_acceptance: { date: Math.floor(Date.now() / 1000), ip: "127.0.0.1" },
      settings: {
        payouts: { schedule: { interval: "daily" } },
      },
    });

    const pool = getPgPool();
    const result = await pool.query(
      `INSERT INTO merchants (name, stripe_account_id, status)
       VALUES ($1, $2, 'pending')
       RETURNING id, stripe_account_id`,
      [name, account.id]
    );

    const row = result.rows[0] as { id: number; stripe_account_id: string };

    return Response.json({
      accountId: row.stripe_account_id,
      merchantId: row.id,
    });
  } catch (err) {
    return Response.json(
      { error: "Failed to create connected account", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

