import { getPgPool } from "@/lib/db";
import { calculateRevenueShare, stripe } from "@/lib/stripe";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get("session_id") || "";

    if (!process.env.STRIPE_SECRET_KEY) {
      return Response.json({ error: "Missing STRIPE_SECRET_KEY" }, { status: 500 });
    }
    if (!sessionId) {
      return Response.json({ error: "Missing session_id" }, { status: 400 });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["payment_intent"],
    });

    const amountCents = session.amount_total || 0;
    const { platformFee, merchantAmount, percentage } = calculateRevenueShare(amountCents);

    const pool = getPgPool();
    await pool.query(`UPDATE orders SET status='paid' WHERE stripe_session_id=$1`, [session.id]);

    const paymentIntentId =
      typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent as any)?.id || null;

    const fundFlow = session.metadata?.fund_flow || "destination_charges";
    const destinationAccount = session.metadata?.destination_account || process.env.STRIPE_CONNECT_ACCOUNT_ID || null;

    // Best-effort: discover the auto-created Transfer from destination charge.
    let transferId: string | null = null;
    let chargeId: string | null = null;
    if (paymentIntentId) {
      try {
        const pi = await stripe.paymentIntents.retrieve(paymentIntentId, {
          expand: ["charges.data.transfer"],
        });
        const charge = (pi as any)?.charges?.data?.[0];
        chargeId = charge?.id || null;
        transferId = typeof charge?.transfer === "string" ? charge.transfer : charge?.transfer?.id || null;
      } catch {
        transferId = null;
      }
    }

    // Separate Charges & Transfers: create a transfer manually after payment succeeded.
    if (!transferId && fundFlow === "separate_charges_and_transfers" && destinationAccount) {
      try {
        const created = await stripe.transfers.create({
          amount: merchantAmount,
          currency: (session.currency || "cad") as any,
          destination: destinationAccount,
          ...(chargeId ? { source_transaction: chargeId } : {}),
          metadata: { checkout_session_id: session.id, fund_flow: fundFlow },
        });
        transferId = created.id;
      } catch {
        // if transfer fails (restricted account), keep transferId null and still return session status
      }
    }

    // Insert a transfer record (best-effort + avoid duplicates).
    try {
      const orderRes = await pool.query(`SELECT id FROM orders WHERE stripe_session_id=$1 LIMIT 1`, [session.id]);
      const orderId = (orderRes.rows[0] as any)?.id as number | undefined;
      if (orderId) {
        const existsRes = await pool.query(
          `SELECT 1 FROM transfers WHERE order_id=$1 AND (stripe_transfer_id=$2 OR $2 IS NULL) LIMIT 1`,
          [orderId, transferId]
        );
        if (existsRes.rowCount === 0) {
          await pool.query(
            `INSERT INTO transfers (order_id, stripe_transfer_id, amount, destination_account, status)
             VALUES ($1,$2,$3,$4,$5)`,
            [
              orderId,
              transferId,
              (merchantAmount / 100).toFixed(2),
              destinationAccount,
              fundFlow === "separate_charges_and_transfers" ? "manual_transfer" : "auto_transfer",
            ]
          );
        }
      }
    } catch {
      // ignore
    }

    const rawItems = session.metadata?.order_items || "[]";
    let items: Array<{ id: string; quantity: number }> = [];
    try {
      const parsed = JSON.parse(rawItems);
      if (Array.isArray(parsed)) {
        items = parsed
          .map((x) => ({
            id: String(x?.id || ""),
            quantity: Math.max(1, Number(x?.quantity || 1)),
          }))
          .filter((x) => x.id);
      }
    } catch {
      items = [];
    }

    return Response.json({
      status: session.payment_status,
      customerEmail: session.customer_details?.email ?? null,
      amount: amountCents / 100,
      currency: session.currency ?? "cad",
      platformFee: platformFee / 100,
      merchantAmount: merchantAmount / 100,
      percentage,
      fundFlow,
      transferId,
      items,
    });
  } catch (err) {
    return Response.json(
      { error: "Verify failed", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

