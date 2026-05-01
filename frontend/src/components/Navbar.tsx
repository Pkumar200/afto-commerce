"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, ShoppingCart, X } from "lucide-react";
import { SearchBar } from "./SearchBar";
import { useCart } from "./CartContext";

type Category = { id: number; name: string; productCount: number };

export function Navbar() {
  const { itemCount } = useCart();
  const [categories, setCategories] = useState<Category[]>([]);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    fetch("/api/categories")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
      .then((data) => setCategories(Array.isArray(data) ? data : []))
      .catch(() => setCategories([]));
  }, []);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-orange-100 bg-white/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <button
          className="inline-flex items-center justify-center rounded-xl border border-orange-100 p-2 text-zinc-700 hover:bg-orange-50 md:hidden"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>

        <Link href="/" className="flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-2xl bg-orange-500 text-white font-black">
            B
          </div>
          <span className="hidden text-lg font-extrabold tracking-tight text-zinc-900 sm:inline">
            Bombay<span className="text-orange-600">Grocer</span>
          </span>
        </Link>

        <div className="hidden flex-1 px-2 md:block">
          <SearchBar />
        </div>

        <nav className="hidden items-center gap-4 md:flex">
          <div className="relative">
            <details className="group">
              <summary className="cursor-pointer list-none rounded-xl px-3 py-2 text-sm font-semibold text-zinc-800 hover:bg-orange-50">
                Categories
              </summary>
              <div className="absolute right-0 mt-2 w-72 overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-lg">
                <div className="max-h-96 overflow-auto">
                  {categories.slice(0, 30).map((c) => (
                    <Link
                      key={c.id}
                      href={`/products?category=${encodeURIComponent(c.name)}`}
                      className="flex items-center justify-between px-4 py-3 text-sm hover:bg-orange-50"
                    >
                      <span className="truncate font-medium text-zinc-900">{c.name}</span>
                      <span className="ml-3 rounded-full bg-orange-50 px-2 py-0.5 text-xs text-orange-700">
                        {c.productCount}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            </details>
          </div>

          <Link
            href="/cart"
            className="relative inline-flex items-center justify-center rounded-xl border border-orange-100 p-2 text-zinc-800 hover:bg-orange-50"
            aria-label="Cart"
          >
            <ShoppingCart className="h-5 w-5" />
            {itemCount ? (
              <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-orange-500 px-1 text-xs font-bold text-white">
                {itemCount}
              </span>
            ) : null}
          </Link>
        </nav>
      </div>

      {mobileOpen ? (
        <div className="border-t border-orange-100 bg-white md:hidden">
          <div className="mx-auto max-w-6xl px-4 py-3">
            <SearchBar />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link
                href="/products"
                onClick={() => setMobileOpen(false)}
                className="rounded-xl border border-orange-100 px-3 py-2 text-sm font-semibold text-zinc-900 hover:bg-orange-50"
              >
                Browse
              </Link>
              <Link
                href="/cart"
                onClick={() => setMobileOpen(false)}
                className="rounded-xl bg-orange-500 px-3 py-2 text-center text-sm font-semibold text-white hover:bg-orange-600"
              >
                Cart ({itemCount})
              </Link>
            </div>

            <div className="mt-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Categories</div>
              <div className="grid grid-cols-1 gap-1">
                {categories.slice(0, 12).map((c) => (
                  <Link
                    key={c.id}
                    href={`/products?category=${encodeURIComponent(c.name)}`}
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-sm hover:bg-orange-50"
                  >
                    <span className="truncate text-zinc-900">{c.name}</span>
                    <span className="text-xs text-zinc-500">{c.productCount}</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}

