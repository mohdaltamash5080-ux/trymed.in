import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { plainGet, plainSet } from './storage';

export interface CartItem { medicineId: string; name: string; pharmacyId: string; pharmacyName: string; pricePaise: number; mrpPaise: number; qty: number }
interface Ctx { items: CartItem[]; count: number; add(i: Omit<CartItem, 'qty'>): void; setQty(pharmacyId: string, id: string, qty: number): void; clearPharmacy(id: string): void }
const CartCtx = createContext<Ctx>(null as any);
export const useCart = () => useContext(CartCtx);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]); const [ready, setReady] = useState(false);
  useEffect(() => { plainGet('cart').then((s) => { if (s) setItems(JSON.parse(s)); }).catch(() => {}).finally(() => setReady(true)); }, []);
  useEffect(() => { if (ready) plainSet('cart', JSON.stringify(items)).catch(() => {}); }, [items, ready]);
  const same = (c: CartItem, p: string, m: string) => c.pharmacyId === p && c.medicineId === m;
  return <CartCtx.Provider value={{
    items, count: items.reduce((n, i) => n + i.qty, 0),
    add: (i) => setItems((cur) => { const f = cur.find((c) => same(c, i.pharmacyId, i.medicineId)); return f ? cur.map((c) => (c === f ? { ...c, qty: Math.min(c.qty + 1, 10) } : c)) : [...cur, { ...i, qty: 1 }]; }),
    setQty: (p, m, q) => setItems((cur) => (q <= 0 ? cur.filter((c) => !same(c, p, m)) : cur.map((c) => (same(c, p, m) ? { ...c, qty: Math.min(q, 10) } : c)))),
    clearPharmacy: (id) => setItems((cur) => cur.filter((c) => c.pharmacyId !== id)),
  }}>{children}</CartCtx.Provider>;
}
