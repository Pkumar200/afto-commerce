import { getPgPool } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { stripe } from "@/lib/stripe";

function toMoney(n: unknown): number {
  const v = Number(n ?? 0);
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 100) / 100;
}

export async function GET(req: Request) {
  const admin = requireAdmin(req);
  if (admin) return admin;

  try {
    const { searchParams } = new URL(req.url);
    const orderId = Number(searchParams.get("orderId") || "");
    if (!orderId || !Number.isFinite(orderId)) {
      return Response.json({ error: "orderId is required" }, { status: 400 });
    }

    const pool = getPgPool();
    const orderRes = await pool.query(
      `SELECT id, stripe_session_id, amount_total, platform_fee, merchant_amount, currency
       FROM orders
       WHERE id=$1`,
      [orderId]
    );

    const order = orderRes.rows[0] as
      | {
          id: number;
          stripe_session_id: string;
          amount_total: string | null;
          platform_fee: string | null;
          merchant_amount: string | null;
          currency: string | null;
        }
      | undefined;

    if (!order) {
      return Response.json({ error: "Order not found" }, { status: 404 });
    }

    const session = await stripe.checkout.sessions.retrieve(order.stripe_session_id, {
      expand: ["payment_intent"],
    });

    const paymentIntentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : (session.payment_intent as any)?.id || null;

    let transferId: string | null = null;
    if (paymentIntentId) {
      const pi = await stripe.paymentIntents.retrieve(paymentIntentId, {
        expand: ["charges.data.transfer"],
      });
      const charge = (pi as any)?.charges?.data?.[0];
      transferId =
        (typeof charge?.transfer === "string" ? charge.transfer : charge?.transfer?.id) ??
        (charge?.transfer_data?.destination ? null : null);
    }

    if (transferId) {
      // Best-effort verify transfer exists
      try {
        await stripe.transfers.retrieve(transferId);
      } catch {
        // ignore
      }
    }

    const orderAmount = toMoney(order.amount_total);
    const platformFee = toMoney(order.platform_fee);
    const merchantAmount = toMoney(order.merchant_amount);
    const platformFeePercent = orderAmount > 0 ? Math.round((platformFee / orderAmount) * 100) : 0;

    return Response.json({
      orderAmount,
      platformFee,
      merchantAmount,
      platformFeePercent,
      stripeBalance: "deducted from platform balance",
      connectedAccountBalance: "credited to merchant account",
      transferId,
      paymentIntentId,
    });
  } catch (err) {
    return Response.json(
      { error: "Failed to load fund flow", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

