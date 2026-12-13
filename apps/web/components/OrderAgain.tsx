'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, RotateCcw } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { rupees } from '@/lib/format';

interface Line { medicineId: string; name: string; status: string; quantity: number; pricePaise: number | null; mrpPaise: number | null }
interface Past { id: string; date: string; pharmacyId: string; pharmacyName: string; ok: Line[]; skipped: number }

/**
 * The customer's recent delivered orders as one-tap repeats. What can be added is checked against the pharmacy's stock and prices today, so the
 * card shows today's total; prescription medicines are never repeated here.
 */
export function OrderAgain({ title = 'Order again', hideWhenInCart = false }: { title?: string; hideWhenInCart?: boolean }) {
  const { user } = useAuth(); const cart = useCart();
  const [rows, setRows] = useState<Past[] | null>(null); const [added, setAdded] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!user || user.role !== 'customer') return; let off = false;
    (async () => {
      const orders = (await api<any[]>('/orders')).filter((o) => o.status === 'delivered').slice(0, 3);
      const out: Past[] = [];
      for (const o of orders) {
        try { const r = await api<any>(`/orders/${o.id}/reorder`); const ok = r.items.filter((i: Line) => i.status === 'ok'); if (ok.length) out.push({ id: o.id, date: o.createdAt, pharmacyId: r.pharmacyId, pharmacyName: r.pharmacyName, ok, skipped: r.items.length - ok.length }); } catch { /* skip an order that cannot be repeated */ }
      }
      if (!off) setRows(out);
    })().catch(() => !off && setRows([]));
    return () => { off = true; };
  }, [user]);
  if (!user || !rows?.length || (hideWhenInCart && cart.count > 0)) return null;
  const add = (p: Past) => { for (const i of p.ok) { cart.add({ medicineId: i.medicineId, name: i.name, pharmacyId: p.pharmacyId, pharmacyName: p.pharmacyName, pricePaise: i.pricePaise!, mrpPaise: i.mrpPaise!, requiresPrescription: false }); cart.setQty(i.medicineId, i.quantity); } setAdded((a) => ({ ...a, [p.id]: true })); };
  return (
    <section aria-labelledby="oa-h" data-testid="order-again">
      <div className="mb-3 flex items-baseline justify-between"><h2 id="oa-h" className="section-title">{title}</h2><Link href="/orders" className="see-all">All orders</Link></div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((p) => { const total = p.ok.reduce((n, i) => n + i.pricePaise! * i.quantity, 0); const names = p.ok.slice(0, 2).map((i) => i.name).join(', ') + (p.ok.length > 2 ? ` +${p.ok.length - 2} more` : '');
          return (
            <li key={p.id} className="card flex flex-col p-4">
              <p className="flex items-center gap-1.5 text-xs text-muted"><RotateCcw size={13} aria-hidden /> {new Date(p.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {p.pharmacyName}</p>
              <p className="mt-1.5 text-sm font-semibold">{names}</p>
              <p className="mt-1 text-xs text-muted">{p.ok.length} {p.ok.length === 1 ? 'item' : 'items'} · {rupees(total)} at today&apos;s prices{p.skipped > 0 ? ` · ${p.skipped} not available now` : ''}</p>
              <div className="mt-3 flex-1" />
              {added[p.id] ? <Link href="/cart" className="btn-outline w-full text-brand"><Check size={16} /> Added. View cart</Link> : <button className="btn-primary w-full" onClick={() => add(p)}>Add to cart</button>}
            </li>); })}
      </ul>
    </section>
  );
}
