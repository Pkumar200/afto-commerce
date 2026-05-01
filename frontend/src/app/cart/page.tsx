"use client";

import Link from "next/link";
import { useState } from "react";
import Image from "next/image";
import { Loader2, Minus, Plus, Trash2 } from "lucide-react";
import { useCart } from "@/components/CartContext";

export default function CartPage() {
  const { items, total, itemCount, removeFromCart, updateQuantity, clearCart } = useCart();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function checkout() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Checkout failed");
      window.location.href = data.url;
    } catch (e) {
      setError(String((e as Error).message || e));
    } finally {
      setLoading(false);
    }
  }

  if (!items.length) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="rounded-3xl border border-orange-100 bg-white p-10 text-center shadow-sm">
          <h1 className="text-2xl font-extrabold text-zinc-900">Your cart is empty</h1>
          <p className="mt-2 text-sm text-zinc-600">Add some snacks and staples to get started.</p>
          <Link
            href="/products"
            className="mt-6 inline-flex rounded-2xl bg-orange-500 px-5 py-3 text-sm font-semibold text-white hover:bg-orange-600"
          >
            Start Shopping
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">Cart</h1>
          <p className="mt-1 text-sm text-zinc-600">{itemCount} items</p>
        </div>
        <button
          onClick={clearCart}
          className="rounded-xl border border-orange-100 bg-white px-3 py-2 text-sm font-semibold text-zinc-800 hover:bg-orange-50"
        >
          Clear cart
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="rounded-2xl border border-orange-100 bg-white shadow-sm">
          <ul className="divide-y divide-orange-100">
            {items.map((it) => (
              <li key={it.id} className="flex gap-4 p-4">
                <div className="relative h-20 w-20 overflow-hidden rounded-2xl border border-orange-100 bg-orange-50">
                  <Image
                    src={it.images?.[0] || "/placeholder-product.svg"}
                    alt={it.name}
                    fill
                    className="object-cover"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-extrabold text-zinc-900">{it.name}</div>
                      <div className="mt-1 text-sm font-semibold text-zinc-700">${it.price.toFixed(2)} CAD</div>
                    </div>
                    <button
                      onClick={() => removeFromCart(it.id)}
                      className="rounded-xl p-2 text-zinc-500 hover:bg-orange-50 hover:text-zinc-700"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <button
                      onClick={() => updateQuantity(it.id, Math.max(1, it.quantity - 1))}
                      className="rounded-xl border border-orange-100 bg-white p-2 hover:bg-orange-50"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <div className="w-12 text-center text-sm font-bold text-zinc-900">{it.quantity}</div>
                    <button
                      onClick={() => updateQuantity(it.id, it.quantity + 1)}
                      className="rounded-xl border border-orange-100 bg-white p-2 hover:bg-orange-50"
                      aria-label="Increase quantity"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <aside className="h-fit rounded-2xl border border-orange-100 bg-white p-5 shadow-sm">
          <div className="text-sm font-extrabold text-zinc-900">Order summary</div>
          <div className="mt-4 space-y-2 text-sm">
            <div className="flex items-center justify-between text-zinc-700">
              <span>Subtotal</span>
              <span className="font-semibold">${total.toFixed(2)} CAD</span>
            </div>
            <div className="flex items-center justify-between text-zinc-700">
              <span>Shipping</span>
              <span className="font-semibold text-emerald-700">Free</span>
            </div>
            <div className="flex items-center justify-between text-zinc-700">
              <span>Total</span>
              <span className="text-base font-extrabold text-zinc-900">${total.toFixed(2)} CAD</span>
            </div>
          </div>

          {error ? <div className="mt-3 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700">{error}</div> : null}

          <button
            disabled={loading}
            onClick={checkout}
            className="mt-5 w-full rounded-2xl bg-orange-500 px-4 py-3 text-sm font-extrabold text-white hover:bg-orange-600 disabled:opacity-60"
          >
            {loading ? (
              <span className="inline-flex items-center justify-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Processing…
              </span>
            ) : (
              "Proceed to Checkout"
            )}
          </button>

          <Link
            href="/products"
            className="mt-3 block text-center text-sm font-semibold text-orange-700 hover:text-orange-800"
          >
            Continue shopping
          </Link>
        </aside>
      </div>
    </div>
  );
}

