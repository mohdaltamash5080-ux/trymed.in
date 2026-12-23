import { DeliveryBadge } from './DeliveryBadge';
import Link from 'next/link';
import { Clock, ShieldCheck, Star, Store, UserCheck } from 'lucide-react';
import { Pharmacy } from '@/lib/api';
import { distance } from '@/lib/format';

export function PharmacyCard({ p }: { p: Pharmacy }) {
  return (
    <div className="card flex gap-3 p-3">
      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded bg-brand-mint text-brand" aria-label="Store photo not provided yet">
        <Store size={30} strokeWidth={1.5} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="truncate text-sm font-semibold">{p.name}</h3>
          <span className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${p.openNow ? 'bg-brand-mint text-brand' : 'bg-black/5 text-muted'}`}><span className={`h-1.5 w-1.5 rounded-full ${p.openNow ? 'live-dot bg-brand' : 'bg-muted/60'}`} aria-hidden />{p.openNow ? 'Open' : `Opens ${p.opensAt}`}</span>
        </div>
        <p className="mt-0.5 text-xs text-muted">{p.locality} · {distance(p.distanceMeters)}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
          <span className="font-bold text-accent-text">{p.estimatedDeliveryMinutes} min est.</span>
          <span className="flex items-center gap-1 text-muted"><Clock size={12} />{p.opensAt}–{p.closesAt}</span>
          {p.pharmacistAvailable && <span className="flex items-center gap-1 text-muted"><UserCheck size={12} />Pharmacist on duty</span>}
        </p>
        <DeliveryBadge mode={p.deliveryMode} className="mt-1.5" />
        <div className="mt-2 flex items-center justify-between">
          <span className="flex items-center gap-1 text-[11px] text-muted">
            {p.isDemo ? 'Demonstration store · not a real business' : <><ShieldCheck size={12} className="text-brand" />Verified</>}
            {p.rating !== null ? <> · <Star size={11} className="fill-accent text-accent" aria-hidden /><b className="text-charcoal">{p.rating.toFixed(1)}</b> ({p.ratingCount} ratings)</> : !p.isDemo ? ' · Not enough ratings yet' : ''}
          </span>
          <Link href={`/search?pharmacy=${p.id}`} className="btn-outline !h-8 !px-3 text-xs">View Store</Link>
        </div>
      </div>
    </div>
  );
}

/** Placeholder shaped like a PharmacyCard while the list loads. */
export function PharmacyCardSkeleton() {
  return (
    <div className="card flex gap-3 p-3" aria-hidden>
      <div className="skeleton h-20 w-20 shrink-0" />
      <div className="min-w-0 flex-1 space-y-2"><div className="skeleton h-4 w-2/3" /><div className="skeleton h-3 w-1/2" /><div className="skeleton h-3 w-3/4" /><div className="flex justify-between pt-1"><div className="skeleton h-3 w-1/3" /><div className="skeleton h-8 w-20" /></div></div>
    </div>
  );
}
