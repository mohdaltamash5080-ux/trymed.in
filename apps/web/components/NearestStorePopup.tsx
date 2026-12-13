'use client';
import { MapPin, X } from 'lucide-react';
import { useLocation } from '@/lib/location';

/** Shown once, right after the customer picks a location: which pharmacy would get their order first. */
export function NearestStorePopup() {
  const { loc, nearby, loading, announce, dismissAnnounce, nearbyFor, modalOpen } = useLocation();
  if (!announce || modalOpen || !loc || loading || !nearby || nearbyFor !== `${loc.lat},${loc.lng}`) return null;
  const store = nearby.serviceable ? nearby.pharmacies.find((p) => p.openNow) : null;
  const km = store ? (store.distanceMeters < 1000 ? `${store.distanceMeters} m` : `${(store.distanceMeters / 1000).toFixed(1)} km`) : '';
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="nearest-title" data-testid="nearest-popup">
      <div className="card w-full max-w-sm p-5">
        <div className="flex items-start justify-between gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-mint text-brand"><MapPin size={20} /></span>
          <button className="btn-ghost h-8 w-8 !px-0" onClick={dismissAnnounce} aria-label="Close"><X size={18} /></button>
        </div>
        {store ? (<>
          <p className="mt-3 text-xs text-muted">Nearest pharmacy to {loc.label}</p>
          <h2 id="nearest-title" className="text-lg font-bold">{store.name}</h2>
          <p className="mt-1 text-sm">{km} away · delivery in about {store.estimatedDeliveryMinutes} min{store.etaSource === 'road' ? '' : ' (estimate)'}</p>
          <p className="mt-3 text-sm text-muted">Orders go to the pharmacy that can reach you soonest. If it cannot take your order, it moves to the next nearest one automatically.</p>
        </>) : (<>
          <h2 id="nearest-title" className="mt-3 text-lg font-bold">No pharmacy open near you</h2>
          <p className="mt-1 text-sm text-muted">{nearby.message ?? 'We do not deliver to this location yet.'}</p>
        </>)}
        <button className="btn-primary mt-4 w-full" onClick={dismissAnnounce}>{store ? 'Start shopping' : 'OK'}</button>
      </div>
    </div>
  );
}
