import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/ProductCard";
import { getBaseUrl } from "@/lib/baseUrl";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const baseUrl = await getBaseUrl();
  const product = await fetchJson<any>(`${baseUrl}/api/products/${encodeURIComponent(id)}`).catch(() => null);
  if (!product) return notFound();

  const related = await fetchJson<{ products: any[] }>(
    `${baseUrl}/api/products?category=${encodeURIComponent(product.category || "")}&page=1&limit=20`
  ).catch(() => ({ products: [] }));

  const relatedProducts = (related.products || []).filter((p) => p.id !== product.id).slice(0, 4);

  const image = product.images?.[0] || "/placeholder-product.svg";
  const inStock = String(product.availability || "").toLowerCase().includes("out") ? false : true;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6">
        <Link href="/products" className="text-sm font-semibold text-orange-700 hover:text-orange-800">
          ← Back to products
        </Link>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <div className="relative aspect-square overflow-hidden rounded-3xl border border-orange-100 bg-orange-50">
          <Image src={image} alt={product.name || "Product"} fill className="object-cover" />
        </div>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
              {product.category || "Grocery"}
            </span>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                inStock ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
              }`}
            >
              {inStock ? "in stock" : "out of stock"}
            </span>
          </div>

          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-zinc-900">
            {product.name || "Unnamed product"}
          </h1>
          <div className="mt-2 text-lg font-bold text-zinc-900">
            ${(Number(product.price) || 0).toFixed(2)} CAD
          </div>

          <div className="mt-4 rounded-2xl border border-orange-100 bg-white p-4 text-sm text-zinc-700">
            <div className="grid gap-2">
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">SKU</span>
                <span className="font-semibold">{product.sku || "—"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">Subcategory</span>
                <span className="font-semibold">{product.subcategory || "—"}</span>
              </div>
            </div>
          </div>

          <div className="mt-6">
            <h2 className="text-sm font-extrabold text-zinc-900">Description</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-zinc-600">
              {product.description || "No description available."}
            </p>
          </div>

          <div className="mt-8">
            <Link
              href="/cart"
              className="inline-flex items-center justify-center rounded-2xl bg-orange-500 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-orange-600"
            >
              Go to cart
            </Link>
          </div>
        </div>
      </div>

      {relatedProducts.length ? (
        <section className="mt-12">
          <h2 className="text-xl font-extrabold tracking-tight text-zinc-900">Related products</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            {relatedProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

