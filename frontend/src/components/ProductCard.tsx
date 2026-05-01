"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { ShoppingCart } from "lucide-react";
import { useCart } from "./CartContext";

type Product = {
  id: string;
  name: string | null;
  price: number | null;
  currency: string | null;
  images?: string[];
  category?: string | null;
};

export function ProductCard({ product }: { product: Product }) {
  const router = useRouter();
  const { addToCart } = useCart();

  const image = product.images?.[0] || "/placeholder-product.svg";
  const price = typeof product.price === "number" ? product.price : 0;

  return (
    <div
      className="group rounded-2xl border border-orange-100 bg-white shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-orange-100/60"
      role="button"
      tabIndex={0}
      onClick={() => router.push(`/product/${product.id}`)}
      onKeyDown={(e) => {
        if (e.key === "Enter") router.push(`/product/${product.id}`);
      }}
    >
      <div className="relative aspect-square overflow-hidden rounded-t-2xl bg-orange-50">
        <Image
          src={image}
          alt={product.name || "Product"}
          fill
          sizes="(max-width: 768px) 50vw, 25vw"
          className="object-cover transition-transform duration-300 group-hover:scale-105"
        />
      </div>

      <div className="p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-full bg-orange-50 px-2.5 py-1 text-xs font-medium text-orange-700">
            {product.category || "Grocery"}
          </span>
          <span className="text-sm font-semibold text-zinc-900">${price.toFixed(2)} CAD</span>
        </div>

        <h3 className="line-clamp-2 min-h-[2.75rem] text-sm font-semibold text-zinc-900">
          {product.name || "Unnamed product"}
        </h3>

        <button
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-3 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-orange-600 active:bg-orange-700"
          onClick={(e) => {
            e.stopPropagation();
            addToCart(
              {
                id: product.id,
                name: product.name || "Unnamed product",
                price,
                images: product.images || [],
              },
              1
            );
          }}
        >
          <ShoppingCart className="h-4 w-4" />
          Add to Cart
        </button>
      </div>
    </div>
  );
}

