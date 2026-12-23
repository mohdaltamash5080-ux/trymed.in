'use client';
import { createContext, useContext, useEffect, useState, ReactNode } from 'react';

export interface CartItem { medicineId: string; name: string; pharmacyId: string; pharmacyName: string; pricePaise: number; mrpPaise: number; qty: number; requiresPrescription: boolean; deliveryMode?: 'trymed' | 'store' }
interface Ctx { items: CartItem[]; loaded: boolean; count: number; add(i: Omit<CartItem, 'qty'>): void; setQty(id: string, qty: number): void; replaceAll(items: CartItem[]): void; remove(id: string): void; clearPharmacy(pharmacyId: string): void; clearRx(pharmacyId: string): void }
const CartCtx = createContext<Ctx>(null as any);
export const useCart = () => useContext(CartCtx);
const KEY = 'trymed.cart';

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => { try { setItems(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch {} setReady(true); }, []);
  useEffect(() => { if (ready) try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {} }, [items, ready]);

  const add: Ctx['add'] = (i) => setItems((cur) => {
    const f = cur.find((c) => c.medicineId === i.medicineId && c.pharmacyId === i.pharmacyId);
    return f ? cur.map((c) => (c === f ? { ...c, qty: Math.min(c.qty + 1, 10) } : c)) : [...cur, { ...i, qty: 1 }];
  });
  const setQty: Ctx['setQty'] = (id, qty) => setItems((cur) => (qty <= 0 ? cur.filter((c) => c.medicineId !== id) : cur.map((c) => (c.medicineId === id ? { ...c, qty: Math.min(qty, 10) } : c))));
  const replaceAll: Ctx['replaceAll'] = (next) => setItems(next);
  const remove: Ctx['remove'] = (id) => setItems((cur) => cur.filter((c) => c.medicineId !== id));
  const clearPharmacy = (pid: string) => setItems((cur) => cur.filter((c) => c.pharmacyId !== pid));
  const clearRx = (pid: string) => setItems((cur) => cur.filter((c) => !(c.pharmacyId === pid && c.requiresPrescription)));
  return <CartCtx.Provider value={{ items, loaded: ready, count: items.reduce((n, i) => n + i.qty, 0), add, setQty, replaceAll, remove, clearPharmacy, clearRx }}>{children}</CartCtx.Provider>;
}
