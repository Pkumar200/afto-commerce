import { getPgPool } from "@/lib/db";
import { stripe } from "@/lib/stripe";

type MerchantRow = {
  id: number;
  name: string;
  stripe_account_id: string | null;
  status: string | null;
  payout_schedule: string | null;
  created_at: string;
};

type OrderRow = {
  id: number;
  stripe_session_id: string | null;
  merchant_id: number | null;
  amount_total: string | null;
  platform_fee: string | null;
  merchant_amount: string | null;
  currency: string | null;
  status: string | null;
  created_at: string;
};

function stripeLiveStatusFromAccount(acct: any): string {
  const transfers = acct?.capabilities?.transfers;
  const card = acct?.capabilities?.card_payments;
  if (transfers === "active" && card === "active") return "active";
  if (acct?.details_submitted) return "pending";
  return "restricted";
}

export async function GET(req: Request) {
  try {
    const pool = getPgPool();
    const merchantsRes = await pool.query<MerchantRow>(
      `SELECT id, name, stripe_account_id, status, payout_schedule, created_at
       FROM merchants
       ORDER BY id ASC`
    );

    const ordersRes = await pool.query<OrderRow>(
      `SELECT id, stripe_session_id, merchant_id, amount_total, platform_fee, merchant_amount, currency, status, created_at
       FROM orders
       ORDER BY created_at DESC
       LIMIT 50`
    );

    const ordersByMerchant = new Map<number, OrderRow[]>();
    for (const o of ordersRes.rows) {
      const mid = o.merchant_id ?? -1;
      if (mid === -1) continue;
      const list = ordersByMerchant.get(mid) ?? [];
      list.push(o);
      ordersByMerchant.set(mid, list);
    }

    const merchants = await Promise.all(
      merchantsRes.rows.map(async (m) => {
        const orders = ordersByMerchant.get(m.id) ?? [];
        const totalOrders = orders.length;
        const totalRevenue = orders.reduce((sum, o) => sum + Number(o.amount_total || 0), 0);

        let liveStatus: string | null = null;
        let chargesEnabled: boolean | null = null;
        let payoutsEnabled: boolean | null = null;
        let requirementsDue: number | null = null;
        if (m.stripe_account_id) {
          try {
            const acct = await stripe.accounts.retrieve(m.stripe_account_id);
            liveStatus = stripeLiveStatusFromAccount(acct);
            chargesEnabled = Boolean((acct as any).charges_enabled);
            payoutsEnabled = Boolean((acct as any).payouts_enabled);
            requirementsDue = Array.isArray((acct as any)?.requirements?.currently_due)
              ? (acct as any).requirements.currently_due.length
              : null;
          } catch {
            liveStatus = null;
          }
        }

        return {
          id: m.id,
          name: m.name,
          stripeAccountId: m.stripe_account_id,
          status: liveStatus ?? m.status ?? "unknown",
          payoutSchedule: m.payout_schedule ?? "daily",
          totalOrders,
          totalRevenue,
          orders,
          chargesEnabled,
          payoutsEnabled,
          requirementsDue,
        };
      })
    );

    return Response.json(merchants);
  } catch (err) {
    return Response.json(
      { error: "Failed to load merchants", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

