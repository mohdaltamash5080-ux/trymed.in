'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { distance } from '@/lib/format';
import { SearchBar } from '@/components/SearchBar';
import { CalendarClock, FileUp, Headset, MapPin, RotateCcw, Search, Store } from 'lucide-react';
import { api, Category, Medicine } from '@/lib/api';
import { useLocation } from '@/lib/location';
import { useAuth } from '@/lib/auth';
import { categoryIcon } from '@/components/icons';
import { ProductRow } from '@/components/ProductRow';
import { MedicineCard } from '@/components/MedicineCard';

export default function Home() {
  const { nearby, loading, loc, setModalOpen } = useLocation();
  const { user } = useAuth();
  const [cats, setCats] = useState<Category[] | null>(null);
  const [recent, setRecent] = useState<Medicine[]>([]);

  useEffect(() => { api<Category[]>('/categories').then(setCats).catch(() => setCats([])); }, []);
  useEffect(() => { try { setRecent(JSON.parse(localStorage.getItem('trymed.viewed') || '[]')); } catch {} }, []);

  const open = nearby?.pharmacies ? [...nearby.pharmacies].sort((x, y) => Number(y.openNow) - Number(x.openNow) || x.distanceMeters - y.distanceMeters).slice(0, 3) : [];

  return (
    <>
      {/* Hero: the first thing a customer needs is a search and the pharmacies around them. */}
      <section className="hero-in grid gap-6 rounded-xl bg-brand px-5 py-7 text-white sm:px-8 sm:py-9 lg:grid-cols-[1.15fr_1fr] lg:gap-10">
        <div className="flex flex-col justify-center">
          <h1 className="max-w-xl text-3xl font-extrabold leading-[1.1] sm:text-[2.6rem]">Medicines from the pharmacy down your street.</h1>
          <p className="mt-3 max-w-md text-[15px] text-white/85">Search a medicine, pick a nearby pharmacy and get it delivered now or at a time you choose.</p>
          <div className="mt-5 max-w-lg"><SearchBar /></div>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
            <Link href="/prescriptions/new" className="inline-flex items-center gap-1.5 text-white underline-offset-4 hover:underline"><FileUp size={16} /> Upload a prescription</Link>
            <Link href="/callback" className="inline-flex items-center gap-1.5 text-white underline-offset-4 hover:underline"><Headset size={16} /> Talk to a pharmacist</Link>
            <Link href="/orders" className="inline-flex items-center gap-1.5 text-white underline-offset-4 hover:underline"><RotateCcw size={16} /> Reorder</Link>
          </div>
        </div>

        <aside aria-label="Pharmacies near you" className="rounded-lg bg-white p-4 text-charcoal shadow-lift dark:bg-[#171D19] dark:text-[#E6EAE7]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold">Pharmacies near you</h2>
            <button className="flex items-center gap-1 text-xs font-semibold text-brand hover:underline" onClick={() => setModalOpen(true)}><MapPin size={13} />{loc ? loc.label : 'Select location'}</button>
          </div>
          {!loc ? (
            <div className="mt-3 text-sm text-muted"><p>Choose where to deliver and we will show the pharmacies that can reach you.</p><button className="btn-primary mt-3" onClick={() => setModalOpen(true)}>Select location</button></div>
          ) : loading || !nearby ? (
            <div className="mt-3 space-y-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-14" />)}</div>
          ) : open.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{nearby.message ?? 'We do not deliver to this location yet.'} <button className="font-semibold text-brand hover:underline" onClick={() => setModalOpen(true)}>Try another location</button></p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {open.map((p) => (
                <li key={p.id}>
                  <Link href={`/search?pharmacy=${p.id}`} className="flex items-center gap-3 rounded py-2.5 hover:bg-brand-mint">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${p.openNow ? 'bg-brand' : 'bg-muted/50'}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{p.name}</span>
                      <span className="block text-xs text-muted">{p.locality} · {distance(p.distanceMeters)} · {p.openNow ? `open until ${p.closesAt}` : `opens at ${p.opensAt}`}</span>
                    </span>
                    <span className="shrink-0 text-right text-xs"><b className="block text-accent-text">{p.estimatedDeliveryMinutes} min</b><span className="text-muted">estimate</span></span>
                  </Link>
                </li>))}
            </ul>
          )}
          {loc && nearby && open.length > 0 && <Link href="/pharmacies" className="see-all mt-1 inline-block">See all pharmacies</Link>}
        </aside>
      </section>

      {/* How it works: a real sequence, so the numbers mean something. */}
      <section className="mt-8 grid gap-4 sm:grid-cols-3" aria-label="How TRYMED works">
        {[
          { n: 1, t: 'Find your medicine', d: 'Search by name, or upload a prescription for medicines that need one.', I: Search },
          { n: 2, t: 'Choose a nearby pharmacy', d: 'Compare prices and delivery time from licensed stores around you.', I: Store },
          { n: 3, t: 'Get it now or later', d: 'Deliver as soon as possible, or book a one-hour window up to 2 days ahead.', I: CalendarClock },
        ].map(({ n, t, d, I }) => (
          <div key={n} className="flex gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-mint text-brand"><I size={20} /></span>
            <div><h3 className="text-[15px] font-bold"><span className="text-muted">{n}.</span> {t}</h3><p className="mt-0.5 text-sm text-muted">{d}</p></div>
          </div>))}
      </section>

      {/* Categories */}
      <section className="mt-10" aria-labelledby="cats">
        <div className="mb-3 flex items-end justify-between">
          <h2 id="cats" className="section-title">Shop by category</h2>
          <Link href="/categories" className="see-all">See all</Link>
        </div>
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
          {cats === null
            ? Array.from({ length: 16 }).map((_, i) => <div key={i} className="skeleton h-24" />)
            : cats.map((c) => {
                const I = categoryIcon(c.slug);
                return (
                  <Link key={c.id} href={`/search?category=${c.slug}`} className="card flex flex-col items-center gap-2 px-2 py-3 text-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-mint text-brand"><I size={22} strokeWidth={1.7} /></span>
                    <span className="text-[13px] font-medium leading-tight">{c.name}</span>
                  </Link>
                );
              })}
        </div>
      </section>

      <ProductRow title="Popular non-prescription products" query="rx=not_required" href="/search?rx=not_required" min={3} />
      <ProductRow title="Healthcare essentials" query="category=first-aid" href="/search?category=first-aid" min={3} />
      <ProductRow title="Daily wellness" query="category=vitamins-supplements" href="/search?category=vitamins-supplements" min={3} />
      <ProductRow title="Personal care" query="category=personal-care" href="/search?category=personal-care" min={3} />

      {recent.length > 0 && (
        <section className="mt-10">
          <h2 className="section-title mb-3">Recently viewed</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">{recent.slice(0, 6).map((m) => <MedicineCard key={m.id} m={m} />)}</div>
        </section>
      )}

      {user && (
        <section className="mt-10">
          <h2 className="section-title mb-3">Order again</h2>
          <Link href="/orders" className="card flex items-center justify-between p-4 text-sm"><span>See your past orders and reorder in one tap.</span><span className="font-semibold text-brand">Your orders</span></Link>
        </section>
      )}
    </>
  );
}
