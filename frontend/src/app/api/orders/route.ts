import { getPgPool } from "@/lib/db";

type OrderRow = {
  order_id: number;
  stripe_session_id: string | null;
  amount_total: string | null;
  platform_fee: string | null;
  merchant_amount: string | null;
  currency: string | null;
  status: string | null;
  created_at: string;
  merchant_id: number | null;
  merchant_name: string | null;
  merchant_stripe_account_id: string | null;
  transfer_id: number | null;
  stripe_transfer_id: string | null;
  transfer_amount: string | null;
  destination_account: string | null;
  transfer_status: string | null;
};

export async function GET() {
  try {
    const pool = getPgPool();
    const res = await pool.query<OrderRow>(
      `
      SELECT
        o.id as order_id,
        o.stripe_session_id,
        o.amount_total,
        o.platform_fee,
        o.merchant_amount,
        o.currency,
        o.status,
        o.created_at,
        m.id as merchant_id,
        m.name as merchant_name,
        m.stripe_account_id as merchant_stripe_account_id,
        t.id as transfer_id,
        t.stripe_transfer_id,
        t.amount as transfer_amount,
        t.destination_account,
        t.status as transfer_status
      FROM orders o
      LEFT JOIN merchants m ON m.id = o.merchant_id
      LEFT JOIN transfers t ON t.order_id = o.id
      ORDER BY o.created_at DESC
      LIMIT 200
      `
    );

    const orders = res.rows.map((r) => {
      const amount = Number(r.amount_total || 0);
      const fee = Number(r.platform_fee || 0);
      const merchantAmount = Number(r.merchant_amount || 0);
      const percentage = amount > 0 ? Math.round((fee / amount) * 100) : 0;

      return {
        id: r.order_id,
        stripeSessionId: r.stripe_session_id,
        amountTotal: amount,
        platformFee: fee,
        merchantAmount,
        percentage,
        currency: r.currency || "CAD",
        status: r.status || "pending",
        createdAt: r.created_at,
        merchant: r.merchant_id
          ? {
              id: r.merchant_id,
              name: r.merchant_name,
              stripeAccountId: r.merchant_stripe_account_id,
            }
          : null,
        transfer: r.transfer_id
          ? {
              id: r.transfer_id,
              stripeTransferId: r.stripe_transfer_id,
              amount: Number(r.transfer_amount || 0),
              destinationAccount: r.destination_account,
              status: r.transfer_status,
            }
          : null,
      };
    });

    return Response.json(orders);
  } catch (err) {
    return Response.json(
      { error: "Failed to fetch orders", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

