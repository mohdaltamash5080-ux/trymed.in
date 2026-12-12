'use client';
import Link from 'next/link';
import { ShoppingCart, Trash2 } from 'lucide-react';
import { useCart } from '@/lib/cart';
import { discountPct, rupees } from '@/lib/format';

export default function Cart() {
  const { items, setQty, remove } = useCart();
  if (items.length === 0) return (
    <div className="card mx-auto flex max-w-md flex-col items-center p-10 text-center"><ShoppingCart size={32} className="text-muted" /><p className="mt-2 font-semibold">Your cart is empty</p><Link href="/search" className="btn-primary mt-4">Browse products</Link></div>
  );
  const groups = Object.values(items.reduce<Record<string, typeof items>>((g, i) => ((g[i.pharmacyId] ||= []).push(i), g), {}));
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-1 text-xl font-bold">Your cart</h1>
      {groups.length > 1 && <p className="mb-3 rounded border border-accent/40 bg-accent/10 p-3 text-sm">Your items come from {groups.length} pharmacies. Each pharmacy is checked out as a separate order.</p>}
      <div className="space-y-4">
        {groups.map((g) => {
          const total = g.reduce((n, i) => n + i.pricePaise * i.qty, 0), mrp = g.reduce((n, i) => n + i.mrpPaise * i.qty, 0);
          return (
            <section key={g[0].pharmacyId} className="card p-4" aria-label={`Items from ${g[0].pharmacyName}`}>
              <h2 className="text-sm font-bold">Sold by {g[0].pharmacyName}</h2>
              <ul className="mt-2 divide-y divide-line">
                {g.map((i) => (
                  <li key={i.medicineId} className="flex items-center justify-between gap-3 py-2.5">
                    <Link href={`/medicine/${i.medicineId}`} className="min-w-0 flex-1 truncate text-sm font-semibold hover:underline">{i.name}</Link>
                    <div className="flex h-8 items-center rounded border border-brand text-brand"><button className="px-2" aria-label={`Decrease ${i.name}`} onClick={() => setQty(i.medicineId, i.qty - 1)}>−</button><span className="min-w-5 text-center text-sm font-bold">{i.qty}</span><button className="px-2" aria-label={`Increase ${i.name}`} onClick={() => setQty(i.medicineId, i.qty + 1)}>+</button></div>
                    <div className="w-20 text-right leading-tight"><div className="font-bold">{rupees(i.pricePaise * i.qty)}</div>{discountPct(i.mrpPaise, i.pricePaise) > 0 && <div className="text-xs text-muted line-through">{rupees(i.mrpPaise * i.qty)}</div>}</div>
                    <button className="btn-ghost h-8 w-8 !px-0 text-danger" aria-label={`Remove ${i.name}`} onClick={() => remove(i.medicineId)}><Trash2 size={16} /></button>
                  </li>))}
              </ul>
              <div className="mt-2 flex items-center justify-between border-t border-line pt-3">
                <div className="text-sm"><span className="text-muted">Items subtotal </span><b>{rupees(total)}</b>{mrp > total && <span className="ml-2 text-brand">you save {rupees(mrp - total)}</span>}<div className="text-xs text-muted">Delivery and platform fees are shown at checkout.</div></div>
                <Link href={`/checkout?pharmacy=${g[0].pharmacyId}`} className="btn-primary">Checkout</Link>
              </div>
            </section>);
        })}
      </div>
      <Link href="/search" className="mt-3 inline-block text-sm font-semibold text-brand hover:underline">Continue shopping</Link>
    </div>
  );
}
