'use client';
import { DeliveryBadge } from './DeliveryBadge';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Plus } from 'lucide-react';
import { Medicine, StoreOffer } from '@/lib/api';
import { chooseStore, distanceLabel } from '@/lib/storeChoice';
import { discountPct, rupees } from '@/lib/format';
import { useCart } from '@/lib/cart';
import { categoryIcon } from './icons';

export function MedicineCard({ m }: { m: Medicine }) {
  const { add, items, setQty } = useCart();
  const Icon = categoryIcon(m.categorySlug);
  const inCart = items.find((i) => i.medicineId === m.id);
  const choice = chooseStore(m, items); const { separateOrder, cheaper } = choice;
  // Once it is in the cart, show the store it was added from, so the price on the card is the price in the cart.
  const store: StoreOffer = inCart ? (m.stores?.find((s) => s.pharmacyId === inCart.pharmacyId) ?? { pharmacyId: inCart.pharmacyId, pharmacyName: inCart.pharmacyName, pricePaise: inCart.pricePaise, mrpPaise: inCart.mrpPaise, distanceM: null }) : choice.store;
  const off = discountPct(store.mrpPaise, store.pricePaise);
  const [flash, setFlash] = useState(false); const [notice, setNotice] = useState('');
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(false), 1000); return () => clearTimeout(t); }, [flash]);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 5000); return () => clearTimeout(t); }, [notice]);
  const addFrom = (s: StoreOffer, separate: boolean) => {
    setFlash(true);
    add({ medicineId: m.id, name: m.name, pharmacyId: s.pharmacyId, pharmacyName: s.pharmacyName, pricePaise: s.pricePaise, mrpPaise: s.mrpPaise, requiresPrescription: m.requiresPrescription, deliveryMode: s.deliveryMode });
    setNotice(separate ? `Added from ${s.pharmacyName}. It is a separate order with its own delivery fee.` : '');
  };

  return (
    <div className="card flex flex-col p-3 transition duration-150 hover:shadow-lift">
      <Link href={`/medicine/${m.id}`} className="block">
        <div className="relative flex h-28 items-center justify-center rounded-md bg-brand-mint text-brand">
          {m.imageUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.imageUrl} alt={m.name} loading="lazy" className="h-full w-full rounded-md bg-white object-contain" /> : <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/80 dark:bg-white/5"><Icon size={32} strokeWidth={1.5} aria-hidden /></span>}
          {off > 0 && <span className="absolute left-0 top-2 rounded-r bg-accent px-1.5 py-0.5 text-[11px] font-bold text-charcoal">{off}% off</span>}
          {m.requiresPrescription && <span className="absolute right-1.5 top-1.5 rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-danger ring-1 ring-danger/30">Rx</span>}
        </div>
        <h3 className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug">{m.name}</h3>
        <p className="mt-0.5 truncate text-xs text-muted">{[m.strength !== '-' ? m.strength : null, m.packSize].filter(Boolean).join(' · ')}</p>
      </Link>
      <div className="mt-2 flex items-end justify-between gap-2">
        <div className="leading-tight">
          <div className="text-[17px] font-extrabold">{rupees(store.pricePaise)}</div>
          {off > 0 && <div className="text-xs text-muted line-through">{rupees(store.mrpPaise)}</div>}
        </div>
        {inCart ? (
          <div className="relative flex h-8 items-center rounded bg-brand text-white">
            {flash && <span className="added-flash absolute inset-0 z-10 flex items-center justify-center gap-1 rounded bg-brand-dark text-xs font-bold" role="status"><Check size={14} aria-hidden /> Added</span>}
            <button className="px-2 text-lg leading-none" aria-label="Decrease quantity" onClick={() => setQty(m.id, inCart.qty - 1)}>−</button>
            <span className="min-w-5 text-center text-sm font-bold">{inCart.qty}</span>
            <button className="px-2 text-lg leading-none" aria-label="Increase quantity" onClick={() => setQty(m.id, inCart.qty + 1)}>+</button>
          </div>
        ) : (
          <button className="btn-primary !h-8 !px-3 text-xs" onClick={() => addFrom(store, separateOrder)}>
            <Plus size={14} /> Add
          </button>
        )}
      </div>
      <p className="mt-1.5 truncate text-[11px] text-muted" title={store.pharmacyName}>{store.pharmacyName}{store.distanceM != null ? ` · ${distanceLabel(store.distanceM)}` : ''}{m.isDemo ? ' · demo' : ''}</p>
      {store.deliveryMode === 'store' && <DeliveryBadge mode={store.deliveryMode} className="mt-1" />}
      {cheaper && !inCart && (
        <button type="button" className="mt-1 text-left text-[11px] font-semibold leading-snug text-brand hover:underline" onClick={() => addFrom(cheaper, true)}>
          {rupees(store.pricePaise - cheaper.pricePaise)} less at {cheaper.pharmacyName}{cheaper.distanceM != null ? `, ${distanceLabel(cheaper.distanceM)} away` : ''}. Add from there
        </button>
      )}
      {notice && <p role="status" className="mt-1 text-[11px] leading-snug text-muted">{notice}</p>}
    </div>
  );
}

export function CardSkeletons({ n = 6 }: { n?: number }) {
  return <>{Array.from({ length: n }).map((_, i) => <div key={i} className="card p-3"><div className="skeleton h-28" /><div className="skeleton mt-3 h-4 w-3/4" /><div className="skeleton mt-2 h-4 w-1/2" /></div>)}</>;
}
