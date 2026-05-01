import Link from "next/link";
import { ProductCard } from "@/components/ProductCard";
import { getBaseUrl } from "@/lib/baseUrl";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; page?: string; sort?: string }>;
}) {
  const sp = await searchParams;
  const category = sp.category || "";
  const page = Math.max(1, Number(sp.page || 1));
  const sort = sp.sort === "price_desc" ? "price_desc" : sp.sort === "price_asc" ? "price_asc" : "price_asc";

  const baseUrl = await getBaseUrl();
  const categories = await fetchJson<Array<{ id: number; name: string; productCount: number }>>(
    `${baseUrl}/api/categories`
  ).catch(() => []);

  const data = await fetchJson<{ products: any[]; total: number; totalPages: number; page: number }>(
    `${baseUrl}/api/products?category=${encodeURIComponent(category)}&page=${page}&limit=20`
  ).catch(() => ({ products: [], total: 0, totalPages: 1, page }));

  const products = (data.products || []).slice().sort((a, b) => {
    const ap = Number(a.price || 0);
    const bp = Number(b.price || 0);
    return sort === "price_desc" ? bp - ap : ap - bp;
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">Products</h1>
          <p className="mt-1 text-sm text-zinc-600">
            {category ? (
              <>
                Filtering by <span className="font-semibold text-orange-700">{category}</span> • {data.total} items
              </>
            ) : (
              <>{data.total} items across all categories</>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-zinc-700">Sort</span>
          <Link
            href={`/products?category=${encodeURIComponent(category)}&page=1&sort=price_asc`}
            className={`rounded-xl px-3 py-2 text-sm font-semibold ${
              sort === "price_asc" ? "bg-orange-500 text-white" : "border border-orange-100 bg-white text-zinc-800 hover:bg-orange-50"
            }`}
          >
            Price ↑
          </Link>
          <Link
            href={`/products?category=${encodeURIComponent(category)}&page=1&sort=price_desc`}
            className={`rounded-xl px-3 py-2 text-sm font-semibold ${
              sort === "price_desc" ? "bg-orange-500 text-white" : "border border-orange-100 bg-white text-zinc-800 hover:bg-orange-50"
            }`}
          >
            Price ↓
          </Link>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-[260px_1fr]">
        <aside className="rounded-2xl border border-orange-100 bg-white p-4 shadow-sm">
          <div className="text-sm font-extrabold text-zinc-900">Categories</div>
          <div className="mt-3 grid gap-1">
            <Link
              href="/products"
              className={`rounded-xl px-3 py-2 text-sm font-semibold ${
                !category ? "bg-orange-50 text-orange-800" : "text-zinc-800 hover:bg-orange-50"
              }`}
            >
              All
            </Link>
            {categories.map((c) => (
              <Link
                key={c.id}
                href={`/products?category=${encodeURIComponent(c.name)}&page=1&sort=${sort}`}
                className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm ${
                  category === c.name ? "bg-orange-50 text-orange-800" : "text-zinc-800 hover:bg-orange-50"
                }`}
              >
                <span className="truncate font-semibold">{c.name}</span>
                <span className="ml-3 text-xs text-zinc-500">{c.productCount}</span>
              </Link>
            ))}
          </div>
        </aside>

        <section>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>

          <div className="mt-8 flex items-center justify-center gap-2">
            {Array.from({ length: data.totalPages }, (_, i) => i + 1).slice(0, 10).map((p) => (
              <Link
                key={p}
                href={`/products?category=${encodeURIComponent(category)}&page=${p}&sort=${sort}`}
                className={`rounded-xl px-3 py-2 text-sm font-semibold ${
                  p === data.page ? "bg-orange-500 text-white" : "border border-orange-100 bg-white text-zinc-800 hover:bg-orange-50"
                }`}
              >
                {p}
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

