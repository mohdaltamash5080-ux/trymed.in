'use client';
import Link from 'next/link';
import { FileText, Plus } from 'lucide-react';
import { Medicine } from '@/lib/api';
import { discountPct, rupees } from '@/lib/format';
import { useCart } from '@/lib/cart';
import { categoryIcon } from './icons';

export function MedicineCard({ m }: { m: Medicine }) {
  const { add, items, setQty } = useCart();
  const Icon = categoryIcon(m.categorySlug);
  const inCart = items.find((i) => i.medicineId === m.id);
  const off = discountPct(m.mrpPaise, m.minPricePaise);

  return (
    <div className="card flex flex-col p-3">
      <Link href={`/medicine/${m.id}`} className="block">
        <div className="relative flex h-28 items-center justify-center rounded bg-brand-mint text-brand">
          <Icon size={40} strokeWidth={1.5} aria-hidden />
          {off > 0 && <span className="absolute left-0 top-2 rounded-r bg-brand px-1.5 py-0.5 text-[11px] font-bold text-white">{off}% OFF</span>}
          {m.requiresPrescription && <span className="absolute right-1.5 top-1.5 rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-danger ring-1 ring-danger/30">Rx</span>}
        </div>
        <h3 className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug">{m.name}</h3>
        <p className="mt-0.5 truncate text-xs text-muted">{[m.strength !== '-' ? m.strength : null, m.packSize].filter(Boolean).join(' · ')}</p>
      </Link>
      <div className="mt-2 flex items-end justify-between gap-2">
        <div className="leading-tight">
          <div className="text-base font-extrabold">{rupees(m.minPricePaise)}</div>
          {off > 0 && <div className="text-xs text-muted line-through">{rupees(m.mrpPaise)}</div>}
        </div>
        {m.requiresPrescription ? (
          <Link href="/prescriptions/new" className="btn-outline !h-8 !px-2.5 text-xs"><FileText size={14} /> Prescription</Link>
        ) : inCart ? (
          <div className="flex h-8 items-center rounded bg-brand text-white">
            <button className="px-2 text-lg leading-none" aria-label="Decrease quantity" onClick={() => setQty(m.id, inCart.qty - 1)}>−</button>
            <span className="min-w-5 text-center text-sm font-bold">{inCart.qty}</span>
            <button className="px-2 text-lg leading-none" aria-label="Increase quantity" onClick={() => setQty(m.id, inCart.qty + 1)}>+</button>
          </div>
        ) : (
          <button className="btn-outline !h-8 !px-3 text-xs font-bold uppercase" onClick={() => add({ medicineId: m.id, name: m.name, pharmacyId: m.bestPharmacyId, pharmacyName: m.bestPharmacyName, pricePaise: m.minPricePaise, mrpPaise: m.mrpPaise, requiresPrescription: false })}>
            <Plus size={14} /> Add
          </button>
        )}
      </div>
      <p className="mt-1.5 truncate text-[11px] text-muted">{m.pharmacyCount} {m.pharmacyCount === 1 ? 'pharmacy' : 'pharmacies'}{m.isDemo ? ' · demo' : ''}</p>
    </div>
  );
}

export function CardSkeletons({ n = 6 }: { n?: number }) {
  return <>{Array.from({ length: n }).map((_, i) => <div key={i} className="card p-3"><div className="skeleton h-28" /><div className="skeleton mt-3 h-4 w-3/4" /><div className="skeleton mt-2 h-4 w-1/2" /></div>)}</>;
}
