import { getPgPool } from "@/lib/db";
import { calculatePlatformFee } from "@/lib/stripe-connect";
import { stripe } from "@/lib/stripe";

type CheckoutItem = {
  id: string;
  name: string;
  price: number;
  quantity: number;
  images?: string[];
};

type Body = {
  items?: CheckoutItem[];
  merchantStripeAccountId?: string;
};

export async function POST(req: Request) {
  try {
    if (!process.env.NEXT_PUBLIC_APP_URL) {
      return Response.json({ error: "Missing NEXT_PUBLIC_APP_URL" }, { status: 500 });
    }

    const body = (await req.json().catch(() => null)) as Body | null;
    const items = body?.items;
    const merchantStripeAccountId = String(body?.merchantStripeAccountId || "").trim();

    if (!merchantStripeAccountId) {
      return Response.json({ error: "merchantStripeAccountId is required" }, { status: 400 });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return Response.json({ error: "No items provided" }, { status: 400 });
    }

    const sanitized = items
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

    const totalCents = lineItems.reduce((sum, li) => sum + (li.price_data.unit_amount || 0) * (li.quantity || 1), 0);
    const { platformFee, merchantAmount } = calculatePlatformFee(totalCents);

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: lineItems,
      mode: "payment",
      success_url: `${process.env.NEXT_PUBLIC_APP_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.NEXT_PUBLIC_APP_URL}/cart`,
      payment_intent_data: {
        application_fee_amount: platformFee,
        transfer_data: { destination: merchantStripeAccountId },
      },
      metadata: {
        order_items: JSON.stringify(sanitized.map((i) => ({ id: i.id, quantity: i.quantity }))),
      },
    });

    const pool = getPgPool();
    const merchantRes = await pool.query(
      `SELECT id FROM merchants WHERE stripe_account_id=$1 LIMIT 1`,
      [merchantStripeAccountId]
    );
    const merchantId = (merchantRes.rows[0] as any)?.id ?? null;

    await pool.query(
      `INSERT INTO orders (stripe_session_id, merchant_id, amount_total, platform_fee, merchant_amount, currency, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        session.id,
        merchantId,
        (totalCents / 100).toFixed(2),
        (platformFee / 100).toFixed(2),
        (merchantAmount / 100).toFixed(2),
        "cad",
        "pending",
      ]
    );

    return Response.json({ url: session.url, platformFee, merchantAmount });
  } catch (err) {
    return Response.json(
      { error: "Connect checkout failed", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

