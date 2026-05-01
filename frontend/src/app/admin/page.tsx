"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, CircleDashed, Loader2, Store, TriangleAlert } from "lucide-react";

type Order = {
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

type Merchant = {
  id: number;
  name: string;
  stripeAccountId: string | null;
  status: string;
  payoutSchedule: string;
  totalOrders: number;
  totalRevenue: number;
  orders?: Order[];
  chargesEnabled?: boolean | null;
  payoutsEnabled?: boolean | null;
  requirementsDue?: number | null;
};

function StatusBadge({ status }: { status: string }) {
  const s = (status || "unknown").toLowerCase();
  const cfg =
    s === "active" || s === "verified"
      ? { cls: "bg-emerald-50 text-emerald-700 border-emerald-200", Icon: CheckCircle2, label: status }
      : s === "pending"
        ? { cls: "bg-orange-50 text-orange-700 border-orange-200", Icon: CircleDashed, label: status }
        : s === "failed"
          ? { cls: "bg-rose-50 text-rose-700 border-rose-200", Icon: TriangleAlert, label: status }
          : s === "restricted"
            ? { cls: "bg-zinc-100 text-zinc-700 border-zinc-200", Icon: CircleAlert, label: status }
            : { cls: "bg-zinc-100 text-zinc-700 border-zinc-200", Icon: CircleAlert, label: status };
  return (
    <span className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1 text-xs font-extrabold ${cfg.cls}`}>
      <cfg.Icon className="h-4 w-4" />
      {cfg.label}
    </span>
  );
}

function fmtMoney(v: string | number | null | undefined) {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toFixed(2);
}

export default function AdminPage() {
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [merchants, setMerchants] = useState<Merchant[]>([]);

  const recentOrders = useMemo(() => {
    const all = merchants.flatMap((m) => (m.orders || []).map((o) => ({ ...o, merchantName: m.name } as any)));
    all.sort((a, b) => (a.created_at > b.created_at ? -1 : 1));
    return all.slice(0, 10) as Array<Order & { merchantName: string }>;
  }, [merchants]);

  const totals = useMemo(() => {
    const all = merchants.flatMap((m) => m.orders || []);
    const totalRevenue = all.reduce((sum, o) => sum + Number(o.amount_total || 0), 0);
    const totalPlatformFees = all.reduce((sum, o) => sum + Number(o.platform_fee || 0), 0);
    return { totalRevenue, totalPlatformFees };
  }, [merchants]);

  async function api<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, {
      ...init,
      headers: {
        "content-type": "application/json",
        ...(init?.headers || {}),
      },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error([json?.error, json?.details].filter(Boolean).join(" — ") || "Request failed");
    return json as T;
  }

  async function refresh() {
    setError(null);
    setLoading(true);
    try {
      const data = await api<Merchant[]>("/api/connect/merchants");
      setMerchants(data);
    } catch (e) {
      setError(String((e as Error).message || e));
    } finally {
      setLoading(false);
    }
  }

  async function createTestMerchant() {
    setError(null);
    setActionLoading("create");
    try {
      await api<{ merchantId: number; accountId: string }>("/api/connect/create-account", {
        method: "POST",
        body: JSON.stringify({ name: "Test Merchant", email: `test-merchant-${Date.now()}@example.com` }),
      });
      await refresh();
    } catch (e) {
      setError(String((e as Error).message || e));
    } finally {
      setActionLoading(null);
    }
  }

  async function simulateVerification(stripeAccountId: string | null, scenario: "success" | "failure" | "restricted") {
    if (!stripeAccountId) return;
    setError(null);
    setActionLoading(`verify:${stripeAccountId}:${scenario}`);
    try {
      await api<{ success: boolean; status: string }>("/api/connect/verify", {
        method: "POST",
        body: JSON.stringify({ accountId: stripeAccountId, scenario }),
      });
      await refresh();
    } catch (e) {
      setError(String((e as Error).message || e));
    } finally {
      setActionLoading(null);
    }
  }

  async function demoCheckout(flow: "destination" | "separate") {
    setError(null);
    setActionLoading(`demo:${flow}`);
    try {
      const path = flow === "separate" ? "/api/checkout/separate" : "/api/checkout";
      const data = await api<{ url: string }>(path, {
        method: "POST",
        body: JSON.stringify({
          items: [{ id: "demo", name: `Demo (${flow})`, price: 1.99, quantity: 1, images: [] }],
        }),
      });
      window.location.href = data.url;
    } catch (e) {
      setError(String((e as Error).message || e));
    } finally {
      setActionLoading(null);
    }
  }

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 10_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900">Platform Admin Dashboard</h1>
          <p className="mt-1 text-sm font-semibold text-zinc-600">Marketplace: Platform + Connected merchants (Stripe Connect)</p>
        </div>
      </div>

      {error ? <div className="mb-5 rounded-2xl bg-rose-50 p-4 text-sm font-semibold text-rose-700">{error}</div> : null}

      <div className="grid gap-6">
        {/* Section 0: Fund Flow Demo */}
        <section className="rounded-3xl border border-orange-100 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-lg font-extrabold text-zinc-900">Fund Flow Demonstration</div>
              <div className="mt-1 text-xs font-semibold text-zinc-600">
                Run demo checkouts to prove Destination Charges and Separate Charges &amp; Transfers.
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => demoCheckout("destination")}
                disabled={actionLoading === "demo:destination"}
                className="inline-flex items-center gap-2 rounded-2xl bg-orange-500 px-4 py-2 text-sm font-extrabold text-white hover:bg-orange-600 disabled:opacity-60"
              >
                {actionLoading === "demo:destination" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Demo: Destination Charges
              </button>
              <button
                onClick={() => demoCheckout("separate")}
                disabled={actionLoading === "demo:separate"}
                className="inline-flex items-center gap-2 rounded-2xl border border-orange-200 bg-white px-4 py-2 text-sm font-extrabold text-orange-700 hover:bg-orange-50 disabled:opacity-60"
              >
                {actionLoading === "demo:separate" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Demo: Separate Charges &amp; Transfers
              </button>
            </div>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-orange-100 bg-orange-50/40 p-4 text-sm font-semibold text-zinc-700">
              <div className="text-xs font-extrabold uppercase text-zinc-600">Destination charges</div>
              <div className="mt-2 space-y-1">
                <div>1. Customer pays on platform checkout.</div>
                <div>2. Platform keeps <span className="font-extrabold text-orange-700">application_fee_amount</span>.</div>
                <div>3. Stripe auto-creates a <span className="font-extrabold text-zinc-900">Transfer</span> to connected account.</div>
              </div>
            </div>
            <div className="rounded-2xl border border-orange-100 bg-orange-50/40 p-4 text-sm font-semibold text-zinc-700">
              <div className="text-xs font-extrabold uppercase text-zinc-600">Separate charges &amp; transfers</div>
              <div className="mt-2 space-y-1">
                <div>1. Customer pays the full amount to platform.</div>
                <div>2. Platform later creates a <span className="font-extrabold text-zinc-900">Transfer</span> to merchant for their share.</div>
                <div>3. Platform fee stays on platform by default.</div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 1: Connected Merchants */}
        <section className="rounded-3xl border border-orange-100 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-2xl bg-orange-500 text-white">
                <Store className="h-5 w-5" />
              </div>
              <div>
                <div className="text-lg font-extrabold text-zinc-900">Connected Merchants</div>
                <div className="text-xs font-semibold text-zinc-600">Custom connected accounts</div>
              </div>
            </div>
            <button
              onClick={createTestMerchant}
              disabled={actionLoading === "create"}
              className="inline-flex items-center gap-2 rounded-2xl bg-orange-500 px-4 py-2 text-sm font-extrabold text-white hover:bg-orange-600 disabled:opacity-60"
            >
              {actionLoading === "create" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Create Test Merchant
            </button>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="text-xs font-extrabold uppercase text-zinc-600">
                <tr className="border-b border-orange-100">
                  <th className="py-3 pr-4">Name</th>
                  <th className="py-3 pr-4">Stripe Account</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Payout</th>
                  <th className="py-3 pr-4">Stripe</th>
                  <th className="py-3 pr-4">Simulate Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-orange-100">
                {merchants.map((m) => (
                  <tr key={m.id} className="align-top">
                    <td className="py-3 pr-4 font-extrabold text-zinc-900">{m.name}</td>
                    <td className="py-3 pr-4 font-mono text-xs text-zinc-700">{m.stripeAccountId || "-"}</td>
                    <td className="py-3 pr-4">
                      <StatusBadge status={m.status} />
                    </td>
                    <td className="py-3 pr-4 font-semibold text-zinc-700">{m.payoutSchedule}</td>
                    <td className="py-3 pr-4 text-xs font-semibold text-zinc-700">
                      <div>charges: {m.chargesEnabled ? "enabled" : "disabled"}</div>
                      <div>payouts: {m.payoutsEnabled ? "enabled" : "disabled"}</div>
                      {typeof m.requirementsDue === "number" ? <div>due: {m.requirementsDue}</div> : null}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-2">
                        {(["success", "failure", "restricted"] as const).map((t) => (
                          <button
                            key={t}
                            disabled={!m.stripeAccountId || actionLoading === `verify:${m.stripeAccountId}:${t}`}
                            onClick={() => simulateVerification(m.stripeAccountId, t)}
                            className="rounded-xl border border-orange-200 bg-white px-3 py-2 text-xs font-extrabold text-orange-700 hover:bg-orange-50 disabled:opacity-60"
                          >
                            {actionLoading === `verify:${m.stripeAccountId}:${t}` ? "Working…" : t}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
                {!merchants.length ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-sm font-semibold text-zinc-600">
                      {loading ? "Loading…" : "No merchants yet. Create one to get started."}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 2: Revenue Share Logic */}
        <section className="rounded-3xl border border-orange-100 bg-white p-6 shadow-sm">
          <div className="text-lg font-extrabold text-zinc-900">Revenue Share Logic</div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="text-xs font-extrabold uppercase text-zinc-600">
                <tr className="border-b border-orange-100">
                  <th className="py-3 pr-4">Order Amount</th>
                  <th className="py-3 pr-4">Platform Share</th>
                  <th className="py-3 pr-4">Merchant Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-orange-100">
                <tr>
                  <td className="py-3 pr-4 font-semibold text-zinc-800">&gt; $100</td>
                  <td className="py-3 pr-4 font-extrabold text-orange-700">10%</td>
                  <td className="py-3 pr-4 font-extrabold text-zinc-900">90%</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-semibold text-zinc-800">$50 - $100</td>
                  <td className="py-3 pr-4 font-extrabold text-orange-700">15%</td>
                  <td className="py-3 pr-4 font-extrabold text-zinc-900">85%</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-semibold text-zinc-800">&lt; $50</td>
                  <td className="py-3 pr-4 font-extrabold text-orange-700">20%</td>
                  <td className="py-3 pr-4 font-extrabold text-zinc-900">80%</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 3: Orders & Revenue */}
        <section className="rounded-3xl border border-orange-100 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-lg font-extrabold text-zinc-900">Orders &amp; Revenue</div>
              <div className="text-xs font-semibold text-zinc-600">Last 10 orders (polls every 10 seconds)</div>
            </div>
            <button
              onClick={refresh}
              className="rounded-2xl border border-orange-100 bg-white px-4 py-2 text-sm font-extrabold text-zinc-800 hover:bg-orange-50"
            >
              Refresh now
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="text-xs font-extrabold uppercase text-zinc-600">
                <tr className="border-b border-orange-100">
                  <th className="py-3 pr-4">Order ID</th>
                  <th className="py-3 pr-4">Amount</th>
                  <th className="py-3 pr-4">Platform Fee</th>
                  <th className="py-3 pr-4">Merchant Amount</th>
                  <th className="py-3 pr-4">%</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-orange-100">
                {recentOrders.map((o) => {
                  const amount = Number(o.amount_total || 0);
                  const fee = Number(o.platform_fee || 0);
                  const pct = amount > 0 ? Math.round((fee / amount) * 100) : 0;
                  return (
                    <tr key={o.id} className="align-top">
                      <td className="py-3 pr-4 font-extrabold text-zinc-900">{o.id}</td>
                      <td className="py-3 pr-4 font-extrabold text-zinc-900">${fmtMoney(o.amount_total)} CAD</td>
                      <td className="py-3 pr-4 font-extrabold text-orange-700">${fmtMoney(o.platform_fee)} CAD</td>
                      <td className="py-3 pr-4 font-extrabold text-zinc-900">${fmtMoney(o.merchant_amount)} CAD</td>
                      <td className="py-3 pr-4 font-extrabold text-zinc-900">{pct}%</td>
                      <td className="py-3 pr-4">
                        <StatusBadge status={String(o.status || "pending")} />
                      </td>
                      <td className="py-3 pr-4 text-xs font-semibold text-zinc-600">{new Date(o.created_at).toLocaleString()}</td>
                    </tr>
                  );
                })}
                {!recentOrders.length ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-sm font-semibold text-zinc-600">
                      No orders yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <div className="mt-4 grid gap-2 rounded-2xl border border-orange-100 bg-orange-50/40 p-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-700">Total revenue</span>
              <span className="font-extrabold text-zinc-900">${totals.totalRevenue.toFixed(2)} CAD</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-700">Total platform fees collected</span>
              <span className="font-extrabold text-orange-700">${totals.totalPlatformFees.toFixed(2)} CAD</span>
            </div>
          </div>
        </section>

      </div>
    </div>
  );
}

