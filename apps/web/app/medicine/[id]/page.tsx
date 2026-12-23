'use client';
import { DeliveryBadge } from '@/components/DeliveryBadge';
import { distanceLabel } from '@/lib/storeChoice';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { LoadError } from '@/components/LoadError';
import Link from 'next/link';
import { AlertTriangle, FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { useLocation } from '@/lib/location';
import { useCart } from '@/lib/cart';
import { discountPct, rupees } from '@/lib/format';
import { categoryIcon } from '@/components/icons';

interface Offer { pharmacyId: string; pharmacyName: string; mrpPaise: number; sellingPricePaise: number; available: number; distanceM?: number | null; deliveryMode?: 'trymed' | 'store' }
interface Alt { id: string; name: string; manufacturer?: string; strength?: string; packSize?: string; requiresPrescription: boolean; minPricePaise: number; mrpPaise: number; pharmacyCount: number }
interface Detail {
  id: string; name: string; brand?: string; genericName?: string; manufacturer?: string; composition?: string; strength?: string; packSize?: string;
  requiresPrescription: boolean; storage?: string; categoryName?: string; isDemo: boolean; offers: Offer[]; imageUrl?: string | null; alternatives?: Alt[];
}

export default function MedicinePage() {
  const { id } = useParams<{ id: string }>();
  const { loc } = useLocation();
  const { add } = useCart();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const geo = loc ? `?lat=${loc.lat}&lng=${loc.lng}` : '';
    api<Detail>(`/medicines/${id}${geo}`).then((r) => {
      setD(r);
      try {
        const cur = JSON.parse(localStorage.getItem('trymed.viewed') || '[]').filter((m: any) => m.id !== r.id);
        const best = r.offers[0];
        if (best) localStorage.setItem('trymed.viewed', JSON.stringify([{ id: r.id, name: r.name, strength: r.strength, packSize: r.packSize, requiresPrescription: r.requiresPrescription, imageUrl: r.imageUrl ?? null, categorySlug: (r as any).categorySlug, minPricePaise: best.sellingPricePaise, mrpPaise: best.mrpPaise, pharmacyCount: r.offers.length, isDemo: r.isDemo, bestPharmacyId: best.pharmacyId, bestPharmacyName: best.pharmacyName }, ...cur].slice(0, 6)));
      } catch {}
    }).catch((e) => setError(e.message));
  }, [id, loc]);

  if (error) return <LoadError message={error} what="medicine" backHref="/search" backLabel="Search medicines" />;
  if (!d) return <div className="grid gap-4 md:grid-cols-2"><div className="skeleton h-72" /><div className="skeleton h-72" /></div>;
  const Icon = categoryIcon();
  const rows: [string, string | undefined][] = [['Manufacturer', d.manufacturer], ['Composition', d.composition], ['Strength', d.strength !== '-' ? d.strength : undefined], ['Pack size', d.packSize], ['Category', d.categoryName], ['Storage', d.storage]];

  return (
    <div className="grid gap-6 md:grid-cols-[360px_1fr]">
      <div className="card flex h-72 items-center justify-center overflow-hidden bg-brand-mint text-brand">{d.imageUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={d.imageUrl} alt={d.name} className="h-full w-full bg-white object-contain" /> : <Icon size={72} strokeWidth={1.2} />}</div>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold">{d.name}</h1>
          <span className={`rounded px-2 py-0.5 text-xs font-bold ${d.requiresPrescription ? 'bg-danger/10 text-danger' : 'bg-brand-mint text-brand'}`}>{d.requiresPrescription ? 'Prescription required' : 'No prescription required'}</span>
        </div>
        {d.genericName && <p className="mt-1 text-sm text-muted">Generic: {d.genericName}</p>}
        <dl className="card mt-4 divide-y divide-line text-sm">
          {rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex gap-4 px-4 py-2"><dt className="w-32 shrink-0 text-muted">{k}</dt><dd>{v}</dd></div>)}
        </dl>
        {d.isDemo && <p className="mt-2 text-xs text-muted">Demonstration product data — not verified medicine information.</p>}

        {d.requiresPrescription && (
          <div className="mt-4 flex gap-3 rounded border border-danger/30 bg-danger/5 p-3 text-sm"><AlertTriangle size={18} className="mt-0.5 shrink-0 text-danger" />
            <div><p className="font-semibold">This medicine is supplied only against a valid prescription.</p><p className="mt-0.5 text-muted">A pharmacist verifies your prescription before it is dispensed. A callback cannot replace a prescription. You can add it to your cart and upload the prescription at checkout.</p>
              <Link href="/prescriptions/new" className="btn-outline mt-2 !h-8"><FileText size={14} /> Upload prescription</Link></div></div>
        )}

        <h2 className="mt-6 text-base font-bold">Available at</h2>
        {d.offers.length === 0 ? <p className="card mt-2 p-4 text-sm text-muted">Not available at pharmacies that deliver to your location right now.</p> : (
          <ul className="mt-2 space-y-2">
            {d.offers.map((o, idx) => (
              <li key={o.pharmacyId} className="card flex items-center justify-between gap-3 p-3">
                <div className="min-w-0"><p className="truncate text-sm font-semibold">{o.pharmacyName}</p>
                  {o.deliveryMode === 'store' && <DeliveryBadge mode={o.deliveryMode} className="mb-0.5" />}
                  <p className="text-xs text-muted">{[o.distanceM != null ? distanceLabel(o.distanceM) : null, o.available <= 5 ? `Only ${o.available} left` : 'In stock'].filter(Boolean).join(' · ')}</p>
                  {d.offers.length > 1 && (idx === 0 && o.distanceM != null || o.sellingPricePaise === Math.min(...d.offers.map((x) => x.sellingPricePaise))) && (
                    <p className="mt-0.5 flex flex-wrap gap-1 text-[11px] font-semibold">
                      {idx === 0 && o.distanceM != null && <span className="rounded bg-brand-mint px-1.5 py-0.5 text-brand-dark">Nearest</span>}
                      {o.sellingPricePaise === Math.min(...d.offers.map((x) => x.sellingPricePaise)) && d.offers.some((x) => x.sellingPricePaise > o.sellingPricePaise) && <span className="rounded bg-accent/20 px-1.5 py-0.5 text-charcoal">Lowest price</span>}
                    </p>)}</div>
                <div className="text-right leading-tight"><div className="font-extrabold">{rupees(o.sellingPricePaise)}</div>{discountPct(o.mrpPaise, o.sellingPricePaise) > 0 && <div className="text-xs text-muted"><span className="line-through">{rupees(o.mrpPaise)}</span> · {discountPct(o.mrpPaise, o.sellingPricePaise)}% off</div>}</div>
                <button className="btn-primary !h-9" onClick={() => add({ medicineId: d.id, name: d.name, pharmacyId: o.pharmacyId, pharmacyName: o.pharmacyName, deliveryMode: o.deliveryMode, pricePaise: o.sellingPricePaise, mrpPaise: o.mrpPaise, requiresPrescription: d.requiresPrescription })}>Add to Cart</button>
              </li>
            ))}
          </ul>
        )}
        {!!d.alternatives?.length && (
          <section className="mt-6" data-testid="alternatives" aria-label="Same composition">
            <h2 className="text-base font-bold">{d.offers.length ? 'Same composition from other brands' : 'Not in stock here. Same composition is available'}</h2>
            <p className="mt-0.5 text-xs text-muted">Same ingredients, strength and form. Brands can differ in pack size and make, so check with your doctor or pharmacist before switching.</p>
            <ul className="mt-2 space-y-2">
              {d.alternatives.map((a) => (
                <li key={a.id}><Link href={`/medicine/${a.id}`} className="card flex items-center justify-between gap-3 p-3 hover:border-brand">
                  <div className="min-w-0"><p className="truncate text-sm font-semibold">{a.name}</p><p className="truncate text-xs text-muted">{[a.manufacturer, a.packSize].filter(Boolean).join(' · ')}{a.requiresPrescription ? ' · Prescription required' : ''}</p></div>
                  <div className="shrink-0 text-right leading-tight"><div className="font-extrabold">{rupees(a.minPricePaise)}</div><div className="text-xs text-muted">{a.pharmacyCount > 1 ? `${a.pharmacyCount} pharmacies` : '1 pharmacy'}</div></div>
                </Link></li>))}
            </ul>
          </section>)}
        <p className="mt-4 text-xs text-muted">This page gives product information only and is not medical advice. Consult a doctor or pharmacist before use.</p>
      </div>
    </div>
  );
}
