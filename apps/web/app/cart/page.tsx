'use client';
import { DeliveryBadge } from '@/components/DeliveryBadge';
import { useState } from 'react';
import Link from 'next/link';
import { FileText, MapPin, Pill, Plus, Trash2 } from 'lucide-react';
import { useCart } from '@/lib/cart';
import { useLocation } from '@/lib/location';
import { freeDeliveryProgress, useDeliveryTerms } from '@/lib/deliveryTerms';
import { discountPct, rupees } from '@/lib/format';
import { EmptyCartArt } from '@/components/EmptyCartArt';
import { OrderAgain } from '@/components/OrderAgain';
import { ConsolidateBanner } from '@/components/ConsolidateBanner';
import { Tween } from '@/components/motion';

function CartSkeleton() {
  return (
    <div className="mx-auto max-w-3xl space-y-4" aria-busy="true" aria-label="Loading your cart">
      <div className="skeleton h-12" />
      {[0, 1].map((k) => (
        <div key={k} className="card space-y-3 p-4">
          <div className="skeleton h-4 w-1/3" />
          {[0, 1].map((r) => <div key={r} className="flex items-center gap-3"><div className="skeleton h-10 w-10 rounded-full" /><div className="flex-1 space-y-2"><div className="skeleton h-4 w-2/3" /><div className="skeleton h-3 w-1/4" /></div><div className="skeleton h-8 w-24" /></div>)}
          <div className="skeleton h-11 w-full" />
        </div>))}
    </div>
  );
}

export default function Cart() {
  const { items, loaded, setQty: setQ, remove: rm } = useCart(); const [leaving, setLeaving] = useState<string[]>([]);
  // A removed row collapses first, then leaves the cart.
  const out = (id: string, then: () => void) => { setLeaving((l) => [...l, id]); setTimeout(() => { then(); setLeaving((l) => l.filter((x) => x !== id)); }, 240); };
  const remove = (id: string) => out(id, () => rm(id));
  const setQty = (id: string, qty: number) => (qty <= 0 ? out(id, () => rm(id)) : setQ(id, qty)); const { loc, nearby, setModalOpen } = useLocation(); const terms = useDeliveryTerms();
  if (!loaded) return <CartSkeleton />;
  if (items.length === 0) return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-10 text-center">
      <EmptyCartArt className="w-48 text-charcoal" />
      <h1 className="mt-4 text-xl font-bold">Nothing in your cart yet</h1>
      <p className="mt-1 text-sm text-muted">Search for a medicine, or upload a prescription. A pharmacy near you takes it from there.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-3"><Link href="/search" className="btn-primary">Start shopping</Link><Link href="/prescriptions/new" className="btn-outline"><FileText size={16} /> Upload prescription</Link></div>
      <div className="mt-10 w-full max-w-3xl text-left"><OrderAgain /></div>
    </div>
  );
  const groups = Object.values(items.reduce<Record<string, typeof items>>((g, i) => ((g[i.pharmacyId] ||= []).push(i), g), {}));
  const eta = nearby?.serviceable ? nearby.pharmacies.find((p) => p.openNow) : null;
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-3 text-xl font-bold">Your cart</h1>
      <div className="mb-4 flex items-center gap-3 rounded-lg border border-brand/25 bg-mint p-3 text-sm">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-brand"><MapPin size={18} /></span>
        {loc ? (
          <p className="min-w-0 flex-1"><b className="text-brand-dark">{eta ? `Delivery in about ${eta.estimatedDeliveryMinutes} min` : 'Delivery time shown at checkout'}</b><span className="block truncate text-xs text-muted">To {loc.label}</span></p>
        ) : <p className="min-w-0 flex-1 font-medium">Choose where to deliver to see your delivery time.</p>}
        <button className="btn-ghost h-8 shrink-0 text-xs font-semibold text-brand" onClick={() => setModalOpen(true)}>{loc ? 'Change' : 'Choose'}</button>
      </div>
      {groups.length > 1 && <p className="mb-3 rounded border border-accent/40 bg-accent/10 p-3 text-sm">Your items come from {groups.length} pharmacies. Each pharmacy is checked out as a separate order.</p>}
      {groups.length > 1 && <ConsolidateBanner />}
      <div className="space-y-4">
        {groups.map((g) => {
          const ready = g.filter((i) => !i.requiresPrescription); const rx = g.filter((i) => i.requiresPrescription);
          const total = ready.reduce((n, i) => n + i.pricePaise * i.qty, 0), mrp = ready.reduce((n, i) => n + i.mrpPaise * i.qty, 0);
          const prog = freeDeliveryProgress(terms, total);
          return (
            <section key={g[0].pharmacyId} className="card overflow-hidden" aria-label={`Items from ${g[0].pharmacyName}`}>
              <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5"><h2 className="truncate text-sm font-bold">Sold by {g[0].pharmacyName}</h2><DeliveryBadge mode={g[0].deliveryMode} /><span className="shrink-0 text-xs text-muted">{g.reduce((n, i) => n + i.qty, 0)} {g.reduce((n, i) => n + i.qty, 0) === 1 ? 'item' : 'items'}</span></div>
              {prog && (
                <div className={`px-4 py-2.5 text-sm ${prog.unlocked ? 'bg-mint text-brand-dark' : 'bg-accent/10'}`} data-testid="free-delivery">
                  <p className="font-medium">{prog.unlocked ? 'You have free delivery on this order.' : `Add ${rupees(prog.left)} more to get free delivery.`}</p>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/10" role="progressbar" aria-valuenow={prog.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to free delivery"><div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${prog.pct}%` }} /></div>
                </div>)}
              <ul className="divide-y divide-line px-4">
                {g.map((i) => (
                  <li key={i.medicineId} className={`flex items-center gap-3 py-3 ${leaving.includes(i.medicineId) ? 'row-out' : ''}`}>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-mint text-brand" aria-hidden><Pill size={18} /></span>
                    <Link href={`/medicine/${i.medicineId}`} className="min-w-0 flex-1 text-sm font-semibold hover:underline"><span className="block truncate">{i.name}</span>{i.requiresPrescription && <span className="mt-0.5 inline-block rounded bg-danger/10 px-1.5 text-[11px] font-bold text-danger">Needs prescription</span>}</Link>
                    <div className="text-right leading-tight">
                      <div className="flex h-8 items-center rounded border border-brand text-brand"><button className="px-2.5" aria-label={`Decrease ${i.name}`} onClick={() => setQty(i.medicineId, i.qty - 1)}>−</button><span className="min-w-5 text-center text-sm font-bold">{i.qty}</span><button className="px-2.5" aria-label={`Increase ${i.name}`} onClick={() => setQty(i.medicineId, i.qty + 1)}>+</button></div>
                      <div className="mt-1 text-sm font-bold"><Tween value={i.pricePaise * i.qty} format={(n) => rupees(Math.round(n))} />{discountPct(i.mrpPaise, i.pricePaise) > 0 && <span className="ml-1.5 text-xs font-normal text-muted line-through">{rupees(i.mrpPaise * i.qty)}</span>}</div>
                    </div>
                    <button className="btn-ghost h-8 w-8 shrink-0 !px-0 text-muted hover:text-danger" aria-label={`Remove ${i.name}`} onClick={() => remove(i.medicineId)}><Trash2 size={16} /></button>
                  </li>))}
              </ul>
              <div className="px-4 pb-1"><Link href="/search" className="inline-flex items-center gap-1 py-2 text-sm font-semibold text-brand hover:underline"><Plus size={15} /> Add more items</Link></div>
              <div className="border-t border-line bg-black/[0.02] px-4 py-3 dark:bg-white/[0.03]">
                {ready.length > 0 && (
                  <dl className="space-y-1 text-sm">
                    <div className="flex justify-between"><dt className="text-muted">Items</dt><dd><Tween value={total} format={(n) => rupees(Math.round(n))} /></dd></div>
                    {mrp > total && <div className="flex justify-between text-brand"><dt>Lower than the printed MRP</dt><dd>−<Tween value={mrp - total} format={(n) => rupees(Math.round(n))} /></dd></div>}
                    {terms && <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd>{total >= terms.freeDeliveryAbovePaise ? <b className="text-brand">Free</b> : `from ${rupees(terms.deliveryFeePaise)}`}</dd></div>}
                    {terms && terms.platformFeePaise > 0 && <div className="flex justify-between"><dt className="text-muted">Platform fee</dt><dd>{rupees(terms.platformFeePaise)}</dd></div>}
                    <p className="pt-0.5 text-xs text-muted">The exact total, with any busy-time fee, is shown before you pay.</p>
                  </dl>)}
                {rx.length > 0 && <div className={`flex items-start gap-1.5 text-xs text-muted ${ready.length ? 'mt-2' : ''}`}><FileText size={14} className="mt-0.5 shrink-0 text-danger" /><span>{rx.length === 1 ? '1 item needs' : `${rx.length} items need`} a prescription. You upload it at checkout; a pharmacist reviews it and sends you a quote.</span></div>}
                <Link href={`/checkout?pharmacy=${g[0].pharmacyId}`} className="btn-primary mt-3 w-full !h-12 text-base">{ready.length ? <>Checkout · <Tween value={total} format={(n) => rupees(Math.round(n))} /></> : 'Upload prescription'}</Link>
              </div>
            </section>);
        })}
      </div>
      <div className="mt-8"><OrderAgain title="Order again" /></div>
    </div>
  );
}
