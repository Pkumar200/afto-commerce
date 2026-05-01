import { getPgPool } from "@/lib/db";
import { calculateRevenueShare, stripe } from "@/lib/stripe";

type CheckoutItem = {
  id: string;
  name: string;
  price: number;
  quantity: number;
  images?: string[];
};

export async function POST(req: Request) {
  try {
    if (!process.env.NEXT_PUBLIC_APP_URL) {
      return Response.json({ error: "Missing NEXT_PUBLIC_APP_URL" }, { status: 500 });
    }
    if (!process.env.STRIPE_CONNECT_ACCOUNT_ID) {
      return Response.json({ error: "Missing STRIPE_CONNECT_ACCOUNT_ID" }, { status: 500 });
    }

    const body = (await req.json().catch(() => null)) as { items?: CheckoutItem[] } | null;
    const items = body?.items;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return Response.json({ error: "No items provided" }, { status: 400 });
    }

    const sanitized: CheckoutItem[] = items
      .map((i) => ({
        id: String(i.id || ""),
        name: String(i.name || "").trim(),
        price: Number(i.price || 0),
        quantity: Math.max(1, Number(i.quantity || 1)),
        images: Array.isArray(i.images) ? i.images : [],
      }))
      .filter((i) => i.id && i.name && Number.isFinite(i.price) && i.price >= 0);

    if (sanitized.length === 0) return Response.json({ error: "Invalid items" }, { status: 400 });

    const lineItems = sanitized.map((item) => ({
      price_data: {
        currency: "cad",
        product_data: { name: item.name, images: item.images?.[0] ? [item.images[0]] : [] },
        unit_amount: Math.round(item.price * 100),
      },
      quantity: item.quantity,
    }));

    const totalAmountCents = lineItems.reduce(
      (sum, li) => sum + (li.price_data.unit_amount || 0) * (li.quantity || 1),
      0
    );
    const { platformFee: platformFeeCents, merchantAmount: merchantAmountCents } = calculateRevenueShare(totalAmountCents);

    // Separate Charges & Transfers:
    // - Charge the full amount on the platform.
    // - After payment succeeds, we create a Transfer to the connected account for merchantAmount.
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: lineItems,
      mode: "payment",
      success_url: `${process.env.NEXT_PUBLIC_APP_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.NEXT_PUBLIC_APP_URL}/cart`,
      metadata: {
        order_items: JSON.stringify(sanitized.map((i) => ({ id: i.id, quantity: i.quantity }))),
        fund_flow: "separate_charges_and_transfers",
        destination_account: process.env.STRIPE_CONNECT_ACCOUNT_ID,
        merchant_amount_cents: String(merchantAmountCents),
        platform_fee_cents: String(platformFeeCents),
      },
    });

    const pool = getPgPool();
    const merchantStripeId = process.env.STRIPE_CONNECT_ACCOUNT_ID;
    const merchantRes = await pool.query(
      `INSERT INTO merchants (name, stripe_account_id, status, payout_schedule)
       VALUES ($1, $2, 'active', 'daily')
       ON CONFLICT (stripe_account_id)
       DO UPDATE SET name=EXCLUDED.name
       RETURNING id`,
      ["BombayGrocer", merchantStripeId]
    );
    const merchantId = (merchantRes.rows[0] as { id: number }).id;

    await pool.query(
      `INSERT INTO orders (stripe_session_id, merchant_id, amount_total, platform_fee, merchant_amount, currency, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        session.id,
        merchantId,
        (totalAmountCents / 100).toFixed(2),
        (platformFeeCents / 100).toFixed(2),
        (merchantAmountCents / 100).toFixed(2),
        "cad",
        "pending",
      ]
    );

    return Response.json({ url: session.url });
  } catch (err) {
    return Response.json(
      { error: "Checkout failed", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

