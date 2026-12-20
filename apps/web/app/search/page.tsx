'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { SearchX } from 'lucide-react';
import { api, Category, Medicine } from '@/lib/api';
import { useLocation } from '@/lib/location';
import { CardSkeletons, MedicineCard } from '@/components/MedicineCard';

function Results() {
  const sp = useSearchParams();
  const router = useRouter();
  const { loc } = useLocation();
  const q = sp.get('q') ?? '', category = sp.get('category') ?? '', rx = sp.get('rx') ?? '', pharmacy = sp.get('pharmacy') ?? '';
  const [min, setMin] = useState(sp.get('minPrice') ?? ''), [max, setMax] = useState(sp.get('maxPrice') ?? '');
  const [cats, setCats] = useState<Category[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [items, setItems] = useState<Medicine[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => { api<Category[]>('/categories').then(setCats).catch(() => {}); }, []);
  useEffect(() => {
    let off = false; setItems(null); setError('');
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (category) p.set('category', category);
    if (rx) p.set('rx', rx);
    if (pharmacy) p.set('pharmacy', pharmacy);
    if (sp.get('minPrice')) p.set('minPrice', sp.get('minPrice')!);
    if (sp.get('maxPrice')) p.set('maxPrice', sp.get('maxPrice')!);
    if (loc) { p.set('lat', String(loc.lat)); p.set('lng', String(loc.lng)); }
    api<Medicine[]>(`/medicines/search?${p}`).then((r) => !off && setItems(r)).catch((e) => !off && setError(e.message));
    return () => { off = true; };
  }, [q, category, rx, pharmacy, sp, loc]);

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(sp.toString()); if (v) p.set(k, v); else p.delete(k); router.push(`/search?${p}`);
  };
  const activeCat = cats.find((c) => c.slug === category);

  return (
    <div className="grid gap-5 md:grid-cols-[220px_1fr]">
      <div className="md:hidden">
        <button type="button" className="btn-outline w-full" aria-expanded={filtersOpen} aria-controls="search-filters" onClick={() => setFiltersOpen((o) => !o)}>
          Filters{[category, rx, min, max, pharmacy].filter(Boolean).length ? ` (${[category, rx, min, max, pharmacy].filter(Boolean).length})` : ''}
        </button>
      </div>
      <aside id="search-filters" className={`card h-fit space-y-4 p-4 md:block ${filtersOpen ? 'block' : 'hidden'}`} aria-label="Filters">
        <div>
          <label htmlFor="f-cat" className="text-xs font-semibold uppercase tracking-wide text-muted">Category</label>
          <select id="f-cat" className="input mt-1" value={category} onChange={(e) => set('category', e.target.value)}>
            <option value="">All categories</option>{cats.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-rx" className="text-xs font-semibold uppercase tracking-wide text-muted">Prescription</label>
          <select id="f-rx" className="input mt-1" value={rx} onChange={(e) => set('rx', e.target.value)}>
            <option value="">All products</option><option value="not_required">No prescription needed</option><option value="required">Prescription required</option>
          </select>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); const p = new URLSearchParams(sp.toString()); if (min) p.set('minPrice', min); else p.delete('minPrice'); if (max) p.set('maxPrice', max); else p.delete('maxPrice'); router.push(`/search?${p}`); }}>
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Price (₹)</span>
          <div className="mt-1 flex gap-2">
            <input aria-label="Minimum price" className="input" inputMode="numeric" placeholder="Min" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} />
            <input aria-label="Maximum price" className="input" inputMode="numeric" placeholder="Max" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))} />
          </div>
          <button className="btn-outline mt-2 w-full">Apply</button>
        </form>
        <p className="text-xs text-muted">Only items in stock at open, verified pharmacies that deliver to your location are shown.</p>
        {(q || category || rx || pharmacy || min || max) && <button className="btn-ghost w-full" onClick={() => router.push('/search')}>Clear all filters</button>}
      </aside>
      <section aria-live="polite">
        <h1 className="mb-3 text-lg font-bold">{q ? `Results for “${q}”` : activeCat ? activeCat.name : 'All products'}{items ? <span className="ml-2 text-sm font-normal text-muted">{items.length} found</span> : null}</h1>
        {error ? <p role="alert" className="card p-4 text-sm text-danger">{error}</p>
          : items === null ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"><CardSkeletons n={8} /></div>
          : items.length === 0 ? (
            <div className="card flex flex-col items-center p-10 text-center"><SearchX size={32} className="text-muted" /><p className="mt-2 font-semibold">No matching products available near you</p><p className="mt-1 text-sm text-muted">Try a different spelling, remove filters, or change your delivery location.</p></div>
          ) : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{items.map((m) => <MedicineCard key={m.id} m={m} />)}</div>}
      </section>
    </div>
  );
}
export default function SearchPage() { return <Suspense><Results /></Suspense>; }
