"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

export type CartItem = {
  id: string;
  name: string;
  price: number;
  quantity: number;
  images?: string[];
};

type CartContextValue = {
  items: CartItem[];
  itemCount: number;
  total: number;
  addToCart: (item: Omit<CartItem, "quantity">, quantity?: number) => void;
  removeFromCart: (id: string) => void;
  updateQuantity: (id: string, quantity: number) => void;
  clearCart: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

const STORAGE_KEY = "bombaygrocer_cart_v1";

function safeNumber(n: unknown) {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
}

function loadInitialCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((x) => ({
        id: String(x.id),
        name: String(x.name || ""),
        price: safeNumber(x.price),
        quantity: Math.max(1, safeNumber(x.quantity)),
        images: Array.isArray(x.images) ? x.images : [],
      }))
      .filter((x) => x.id && x.name);
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);

  useEffect(() => {
    setItems(loadInitialCart());
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
  }, [items]);

  const value = useMemo<CartContextValue>(() => {
    const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
    const total = items.reduce((sum, i) => sum + i.quantity * i.price, 0);

    return {
      items,
      itemCount,
      total,
      addToCart: (item, quantity = 1) => {
        const q = Math.max(1, safeNumber(quantity));
        setItems((prev) => {
          const idx = prev.findIndex((p) => p.id === item.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = { ...next[idx], quantity: next[idx].quantity + q };
            return next;
          }
          return [...prev, { ...item, quantity: q }];
        });
      },
      removeFromCart: (id) => setItems((prev) => prev.filter((p) => p.id !== id)),
      updateQuantity: (id, quantity) => {
        const q = Math.max(1, safeNumber(quantity));
        setItems((prev) => prev.map((p) => (p.id === id ? { ...p, quantity: q } : p)));
      },
      clearCart: () => setItems([]),
    };
  }, [items]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}

