'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { useLocation } from '@/lib/location';
import { rupees } from '@/lib/format';
import { distanceLabel } from '@/lib/storeChoice';

interface Candidate { pharmacyId: string; pharmacyName: string; distanceM: number; totalPaise: number; lines: { medicineId: string; pricePaise: number; mrpPaise: number; qty: number }[] }

/** Shown when the cart is split across stores but one store (the nearest that can) could supply all of it. The customer decides. */
export function ConsolidateBanner() {
  const { items, replaceAll } = useCart(); const { loc } = useLocation();
  const [best, setBest] = useState<Candidate | null>(null);
  const stores = new Set(items.map((i) => i.pharmacyId)).size;
  const key = items.map((i) => `${i.medicineId}:${i.qty}`).sort().join(',');
  useEffect(() => {
    setBest(null);
    if (stores < 2 || !loc) return;
    // One line per medicine: the same medicine in two stores counts once.
    const qty = new Map<string, number>(); for (const i of items) qty.set(i.medicineId, Math.min((qty.get(i.medicineId) ?? 0) + i.qty, 10));
    const q = [...qty].map(([id, n]) => `${id}:${n}`).join(',');
    let live = true;
    api<Candidate[]>(`/medicines/consolidate?items=${q}&lat=${loc.lat}&lng=${loc.lng}`).then((r) => { if (live && Array.isArray(r) && r.length) setBest(r[0]); }).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, stores, loc?.lat, loc?.lng]);
  if (!best || stores < 2) return null;

  const now = items.reduce((n, i) => n + i.pricePaise * i.qty, 0);
  const diff = best.totalPaise - now;
  const move = () => replaceAll(best.lines.map((l) => {
    const old = items.find((i) => i.medicineId === l.medicineId)!;
    return { medicineId: l.medicineId, name: old.name, pharmacyId: best.pharmacyId, pharmacyName: best.pharmacyName, pricePaise: l.pricePaise, mrpPaise: l.mrpPaise, qty: l.qty, requiresPrescription: old.requiresPrescription };
  }));
  return (
    <div className="mb-3 rounded-lg border border-brand/30 bg-mint p-3 text-sm" data-testid="consolidate">
      <p className="font-semibold text-brand-dark">{best.pharmacyName} ({distanceLabel(best.distanceM)}) has everything in your cart.</p>
      <p className="mt-0.5 text-muted">
        One order and one delivery fee instead of {stores}.{' '}
        {diff === 0 ? 'The medicine total stays the same.' : diff < 0 ? `Medicines cost ${rupees(-diff)} less.` : `Medicines cost ${rupees(diff)} more, before the delivery fees you save.`}
      </p>
      <button type="button" className="btn-primary mt-2 !h-9" onClick={move}>Move everything to {best.pharmacyName}</button>
    </div>
  );
}
