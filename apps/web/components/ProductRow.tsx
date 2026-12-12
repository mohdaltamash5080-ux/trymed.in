'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, Medicine } from '@/lib/api';
import { useLocation } from '@/lib/location';
import { CardSkeletons, MedicineCard } from './MedicineCard';

export function ProductRow({ title, query, href, min = 1 }: { title: string; query: string; href?: string; min?: number }) {
  const { loc } = useLocation();
  const [items, setItems] = useState<Medicine[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let off = false; setItems(null); setError(false);
    const geo = loc ? `&lat=${loc.lat}&lng=${loc.lng}` : '';
    api<Medicine[]>(`/medicines/search?${query}${geo}`).then((r) => !off && setItems(r)).catch(() => !off && setError(true));
    return () => { off = true; };
  }, [query, loc]);

  if (items && items.length < min) return null; // a row with only one or two products looks broken; it reappears once there is more stock
  return (
    <section className="mt-10" aria-labelledby={`h-${title}`}>
      <div className="mb-3 flex items-end justify-between">
        <h2 id={`h-${title}`} className="section-title">{title}</h2>
        {href && <Link href={href} className="see-all">See all</Link>}
      </div>
      {error ? <p className="card p-4 text-sm text-muted">Could not load products. Please refresh.</p> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {items ? items.slice(0, 6).map((m) => <MedicineCard key={m.id} m={m} />) : <CardSkeletons />}
        </div>
      )}
    </section>
  );
}
