import Link from "next/link";
import { ProductCard } from "@/components/ProductCard";
import { getBaseUrl } from "@/lib/baseUrl";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    category?: string;
    minPrice?: string;
    maxPrice?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const sp = await searchParams;
  const q = sp.q || "";
  const category = sp.category || "";
  const minPrice = sp.minPrice || "";
  const maxPrice = sp.maxPrice || "";
  const sort = (sp.sort as any) || "relevance";
  const page = Math.max(1, Number(sp.page || 1));

  const baseUrl = await getBaseUrl();
  const categories = await fetchJson<Array<{ id: number; name: string; productCount: number }>>(
    `${baseUrl}/api/categories`
  ).catch(() => []);

  const url = `${baseUrl}/api/search?q=${encodeURIComponent(q)}&category=${encodeURIComponent(
    category
  )}&minPrice=${encodeURIComponent(minPrice)}&maxPrice=${encodeURIComponent(
    maxPrice
  )}&sort=${encodeURIComponent(sort)}&page=${page}`;

  const data = await fetchJson<{ hits: any[]; total: number; totalPages: number; page: number }>(url).catch(() => ({
    hits: [],
    total: 0,
    totalPages: 1,
    page,
  }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">Search</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Found <span className="font-semibold text-orange-700">{data.total}</span> results for{" "}
          <span className="font-semibold text-zinc-900">“{q || "all"}”</span>
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-[260px_1fr]">
        <aside className="rounded-2xl border border-orange-100 bg-white p-4 shadow-sm">
          <div className="text-sm font-extrabold text-zinc-900">Filters</div>

          <div className="mt-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Category</div>
            <div className="mt-2 grid gap-1">
              <Link
                href={`/search?q=${encodeURIComponent(q)}&page=1`}
                className={`rounded-xl px-3 py-2 text-sm font-semibold ${
                  !category ? "bg-orange-50 text-orange-800" : "text-zinc-800 hover:bg-orange-50"
                }`}
              >
                All
              </Link>
              {categories.slice(0, 20).map((c) => (
                <Link
                  key={c.id}
                  href={`/search?q=${encodeURIComponent(q)}&category=${encodeURIComponent(c.name)}&page=1`}
                  className={`rounded-xl px-3 py-2 text-sm ${
                    category === c.name ? "bg-orange-50 text-orange-800" : "text-zinc-800 hover:bg-orange-50"
                  }`}
                >
                  <span className="font-semibold">{c.name}</span>
                </Link>
              ))}
            </div>
          </div>

          <div className="mt-6">
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Price range</div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <input
                readOnly
                value={minPrice}
                className="rounded-xl border border-orange-100 bg-white px-3 py-2 text-sm text-zinc-700"
                placeholder="Min"
              />
              <input
                readOnly
                value={maxPrice}
                className="rounded-xl border border-orange-100 bg-white px-3 py-2 text-sm text-zinc-700"
                placeholder="Max"
              />
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              Tip: add <code className="rounded bg-orange-50 px-1">minPrice</code> /{" "}
              <code className="rounded bg-orange-50 px-1">maxPrice</code> in the URL.
            </p>
          </div>
        </aside>

        <section>
          <div className="mb-4 flex items-center justify-end gap-2">
            <span className="text-sm font-semibold text-zinc-700">Sort</span>
            {[
              { id: "relevance", label: "Relevance" },
              { id: "price_asc", label: "Price ↑" },
              { id: "price_desc", label: "Price ↓" },
            ].map((o) => (
              <Link
                key={o.id}
                href={`/search?q=${encodeURIComponent(q)}&category=${encodeURIComponent(
                  category
                )}&minPrice=${encodeURIComponent(minPrice)}&maxPrice=${encodeURIComponent(maxPrice)}&sort=${o.id}&page=1`}
                className={`rounded-xl px-3 py-2 text-sm font-semibold ${
                  sort === o.id
                    ? "bg-orange-500 text-white"
                    : "border border-orange-100 bg-white text-zinc-800 hover:bg-orange-50"
                }`}
              >
                {o.label}
              </Link>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {data.hits.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>

          <div className="mt-8 flex items-center justify-center gap-2">
            {Array.from({ length: data.totalPages }, (_, i) => i + 1).slice(0, 10).map((p) => (
              <Link
                key={p}
                href={`/search?q=${encodeURIComponent(q)}&category=${encodeURIComponent(
                  category
                )}&minPrice=${encodeURIComponent(minPrice)}&maxPrice=${encodeURIComponent(
                  maxPrice
                )}&sort=${encodeURIComponent(sort)}&page=${p}`}
                className={`rounded-xl px-3 py-2 text-sm font-semibold ${
                  p === data.page
                    ? "bg-orange-500 text-white"
                    : "border border-orange-100 bg-white text-zinc-800 hover:bg-orange-50"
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

