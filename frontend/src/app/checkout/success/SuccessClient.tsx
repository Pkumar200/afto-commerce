"use client";

import Link from "next/link";
import { useCart } from "@/components/CartContext";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, PartyPopper } from "lucide-react";

type VerifyResponse = {
  status: string;
  customerEmail: string | null;
  amount: number;
  platformFee?: number;
  merchantAmount?: number;
  percentage?: number;
  currency: string;
  items: Array<{ id: string; quantity: number }>;
};

export default function SuccessClient() {
  const { clearCart } = useCart();
  const params = useSearchParams();
  const sessionId = params.get("session_id") || "";

  const [status, setStatus] = useState<string>("loading");
  const [amount, setAmount] = useState<number>(0);
  const [platformFee, setPlatformFee] = useState<number>(0);
  const [merchantAmount, setMerchantAmount] = useState<number>(0);
  const [percentage, setPercentage] = useState<number>(0);
  const [currency, setCurrency] = useState<string>("cad");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Best-effort: clear cart after successful redirect from Stripe.
    clearCart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!sessionId) {
      setStatus("missing_session");
      return;
    }
    setError(null);
    fetch(`/api/checkout/verify?session_id=${encodeURIComponent(sessionId)}`)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok) throw new Error(j?.error || "Verification failed");
        const data = j as VerifyResponse;
        setStatus(String(data.status || "unknown"));
        setAmount(Number(data.amount || 0));
        setPlatformFee(Number(data.platformFee || 0));
        setMerchantAmount(Number(data.merchantAmount || 0));
        setPercentage(Number(data.percentage || 0));
        setCurrency(String(data.currency || "cad"));
      })
      .catch((e) => {
        setError(String((e as Error).message || e));
        setStatus("error");
      });
  }, [sessionId]);

  const prettyCurrency = useMemo(() => currency?.toUpperCase?.() || "CAD", [currency]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <div className="relative overflow-hidden rounded-3xl border border-orange-100 bg-white p-10 text-center shadow-sm">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(249,115,22,0.18),transparent_55%)]" />
        <div className="pointer-events-none absolute -top-10 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-orange-200/40 blur-2xl" />

        <div className="relative">
          <div className="mx-auto inline-flex items-center justify-center rounded-2xl bg-emerald-50 p-3 text-emerald-700">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-zinc-900">Order Confirmed!</h1>
          <p className="mt-2 text-sm text-zinc-600">Thank you! Your payment was successful.</p>

          <div className="mt-6 rounded-2xl border border-orange-100 bg-orange-50/40 p-4 text-left">
            {error ? (
              <div className="text-sm font-semibold text-rose-700">{error}</div>
            ) : (
              <div className="grid gap-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-600">Payment status</span>
                  <span className="font-semibold text-zinc-900">{status}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-600">Amount paid</span>
                  <span className="font-extrabold text-zinc-900">
                    ${amount.toFixed(2)} {prettyCurrency}
                  </span>
                </div>

                <div className="rounded-xl border border-orange-100 bg-white p-3">
                  <div className="text-xs font-extrabold uppercase text-zinc-600">Revenue share</div>
                  <div className="mt-2 grid gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-600">Platform fee ({percentage || 0}%)</span>
                      <span className="font-extrabold text-orange-700">${platformFee.toFixed(2)} {prettyCurrency}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-600">Merchant receives</span>
                      <span className="font-extrabold text-zinc-900">${merchantAmount.toFixed(2)} {prettyCurrency}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link
              href="/products"
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-orange-500 px-5 py-3 text-sm font-semibold text-white hover:bg-orange-600"
            >
              <PartyPopper className="h-4 w-4" />
              Continue Shopping
            </Link>
            <Link
              href="/cart"
              className="rounded-2xl border border-orange-200 bg-white px-5 py-3 text-sm font-semibold text-orange-700 hover:bg-orange-50"
            >
              View cart
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

