import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { CatalogProduct } from '../api/catalog';

export type CartItem = { product: CatalogProduct; quantity: number };
type CartContextValue = { items: CartItem[]; count: number; total: number; add: (product: CatalogProduct) => void; remove: (variantId: number) => void; setQuantity: (variantId: number, quantity: number) => void; clear: () => void };
const STORAGE_KEY = 'retailcare.cart';
const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => { try { return normalizeItems(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')); } catch { return []; } });
  const persist = (next: CartItem[]) => { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); setItems(next); };
  const value = useMemo<CartContextValue>(() => ({
    items, count: items.reduce((sum, item) => sum + item.quantity, 0), total: items.reduce((sum, item) => sum + (item.product.price ?? 0) * item.quantity, 0),
    add: (product) => {
      if (product.variant_id === null || product.price === null || product.quantity <= 0) return;
      const found = items.find((item) => item.product.variant_id === product.variant_id);
      persist(found ? items.map((item) => item.product.variant_id === product.variant_id ? { ...item, quantity: Math.min(item.quantity + 1, product.quantity) } : item) : [...items, { product, quantity: 1 }]);
    },
    remove: (variantId) => persist(items.filter((item) => item.product.variant_id !== variantId)),
    setQuantity: (variantId, quantity) => { const item = items.find((entry) => entry.product.variant_id === variantId); if (!item) return; if (!Number.isInteger(quantity) || quantity <= 0) persist(items.filter((entry) => entry.product.variant_id !== variantId)); else persist(items.map((entry) => entry.product.variant_id === variantId ? { ...entry, quantity: Math.min(quantity, entry.product.quantity) } : entry)); },
    clear: () => persist([]),
  }), [items]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
export function useCart() { const context = useContext(CartContext); if (!context) throw new Error('useCart must be used inside CartProvider'); return context; }

function normalizeItems(value: unknown): CartItem[] {
  if (!Array.isArray(value)) return [];
  const grouped = new Map<number, CartItem>();
  for (const entry of value) {
    const item = entry as CartItem;
    const variantId = item?.product?.variant_id;
    const stock = item?.product?.quantity;
    if (typeof variantId !== 'number' || !Number.isInteger(variantId) || typeof stock !== 'number' || !Number.isInteger(stock) || stock < 1 || !Number.isInteger(item.quantity) || item.quantity < 1) continue;
    const current = grouped.get(variantId);
    grouped.set(variantId, { product: item.product, quantity: Math.min(stock, (current?.quantity ?? 0) + item.quantity) });
  }
  return [...grouped.values()];
}
