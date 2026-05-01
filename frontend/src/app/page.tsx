import Link from "next/link";
import { SearchBar } from "@/components/SearchBar";
import { ProductCard } from "@/components/ProductCard";
import { getBaseUrl } from "@/lib/baseUrl";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}

export default async function Home() {
  const baseUrl = await getBaseUrl();
  const categories = await fetchJson<Array<{ id: number; name: string; productCount: number }>>(
    `${baseUrl}/api/categories`
  ).catch(() => []);

  const list = await fetchJson<{ products: any[] }>(`${baseUrl}/api/products?page=1&limit=50`).catch(() => ({
    products: [],
  }));

  const products = (list.products || []).slice().sort(() => Math.random() - 0.5).slice(0, 8);

  return (
    <div className="relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-b from-orange-50 via-white to-white" />
      <div className="relative mx-auto max-w-6xl px-4 py-10">
        <section className="rounded-3xl border border-orange-100 bg-white/70 p-8 shadow-sm backdrop-blur">
          <div className="grid gap-8 md:grid-cols-2 md:items-center">
            <div>
              <p className="inline-flex items-center rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
                Fresh picks • Indian pantry staples
              </p>
              <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-zinc-900 md:text-5xl">
                Bring the{" "}
                <span className="bg-gradient-to-r from-orange-600 to-amber-500 bg-clip-text text-transparent">
                  bazaar
                </span>{" "}
                home
              </h1>
              <p className="mt-3 max-w-prose text-zinc-600">
                Search snacks, spices, lentils, atta and more. Fast checkout, clean UI, and powerful
                search.
              </p>

              <div className="mt-6 max-w-xl">
                <SearchBar />
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/products"
                  className="rounded-2xl bg-orange-500 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-orange-600"
                >
                  Browse all products
                </Link>
                <Link
                  href="/search?q=chips"
                  className="rounded-2xl border border-orange-200 bg-white px-5 py-3 text-sm font-semibold text-orange-700 hover:bg-orange-50"
                >
                  Try “chips”
                </Link>
              </div>
            </div>

            <div className="hidden md:block">
              <div className="grid grid-cols-2 gap-4">
                {categories.slice(0, 4).map((c) => (
                  <Link
                    key={c.id}
                    href={`/products?category=${encodeURIComponent(c.name)}`}
                    className="rounded-3xl border border-orange-100 bg-gradient-to-br from-orange-50 to-white p-5 shadow-sm hover:shadow-md"
                  >
                    <div className="text-sm font-semibold text-zinc-900">{c.name}</div>
                    <div className="mt-1 text-xs text-zinc-500">{c.productCount} items</div>
                    <div className="mt-4 inline-flex rounded-full bg-orange-500/10 px-3 py-1 text-xs font-semibold text-orange-700">
                      Shop →
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="mt-10">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-zinc-900">Featured categories</h2>
              <p className="mt-1 text-sm text-zinc-600">Explore what’s popular across the store.</p>
            </div>
            <Link href="/products" className="text-sm font-semibold text-orange-700 hover:text-orange-800">
              View all →
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {categories.map((c) => (
              <Link
                key={c.id}
                href={`/products?category=${encodeURIComponent(c.name)}`}
                className="rounded-2xl border border-orange-100 bg-white px-4 py-3 text-sm font-semibold text-zinc-900 shadow-sm hover:bg-orange-50"
              >
                <div className="truncate">{c.name}</div>
                <div className="mt-1 text-xs font-medium text-zinc-500">{c.productCount} items</div>
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-zinc-900">Featured products</h2>
              <p className="mt-1 text-sm text-zinc-600">A quick taste of what you can shop today.</p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
