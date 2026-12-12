'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FileUp, Headset, MapPin, Pill, RotateCcw, Store } from 'lucide-react';
import { api, Category, Medicine } from '@/lib/api';
import { useLocation } from '@/lib/location';
import { useAuth } from '@/lib/auth';
import { categoryIcon } from '@/components/icons';
import { PharmacyCard } from '@/components/PharmacyCard';
import { ProductRow } from '@/components/ProductRow';
import { MedicineCard } from '@/components/MedicineCard';

const quick = [
  { label: 'Upload Prescription', href: '/prescriptions/new', icon: FileUp },
  { label: 'Order Medicines', href: '/search', icon: Pill },
  { label: 'Find Nearby Pharmacies', href: '/pharmacies', icon: MapPin },
  { label: 'Talk to a Pharmacist', href: '/callback', icon: Headset },
  { label: 'Reorder Medicines', href: '/orders', icon: RotateCcw },
];

export default function Home() {
  const { nearby, loading, loc, setModalOpen } = useLocation();
  const { user } = useAuth();
  const [cats, setCats] = useState<Category[] | null>(null);
  const [recent, setRecent] = useState<Medicine[]>([]);

  useEffect(() => { api<Category[]>('/categories').then(setCats).catch(() => setCats([])); }, []);
  useEffect(() => { try { setRecent(JSON.parse(localStorage.getItem('trymed.viewed') || '[]')); } catch {} }, []);

  return (
    <>
      {/* Compact banner */}
      <section className="flex items-center justify-between gap-6 rounded-lg bg-brand px-6 py-6 text-white">
        <div className="max-w-lg">
          <h1 className="text-2xl font-extrabold leading-tight sm:text-3xl">Your medicines, delivered to your doorstep.</h1>
          <p className="mt-1.5 text-sm text-white/85">Order from trusted pharmacies near you.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/search" className="btn bg-white text-brand hover:bg-brand-mint">Order Medicines</Link>
            <Link href="/prescriptions/new" className="btn border border-white/60 text-white hover:bg-white/10">Upload Prescription</Link>
          </div>
        </div>
        <div className="hidden shrink-0 grid-cols-3 gap-2 text-brand sm:grid" aria-hidden>
          {['fever-pain-relief', 'vitamins-supplements', 'first-aid', 'cold-cough', 'baby-care', 'healthcare-devices'].map((s) => {
            const I = categoryIcon(s); return <div key={s} className="flex h-16 w-16 items-center justify-center rounded bg-white/95"><I size={26} strokeWidth={1.6} /></div>;
          })}
        </div>
      </section>

      {/* Quick actions */}
      <section className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" aria-label="Quick actions">
        {quick.map(({ label, href, icon: I }) => (
          <Link key={label} href={href} className="card flex items-center gap-3 px-3 py-3 hover:border-brand">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-brand-mint text-brand"><I size={18} /></span>
            <span className="text-sm font-semibold leading-tight">{label}</span>
          </Link>
        ))}
      </section>

      {/* Categories */}
      <section className="mt-8" aria-labelledby="cats">
        <div className="mb-3 flex items-end justify-between">
          <h2 id="cats" className="text-lg font-bold">Shop by category</h2>
          <Link href="/categories" className="text-sm font-semibold text-brand hover:underline">See all</Link>
        </div>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
          {cats === null
            ? Array.from({ length: 16 }).map((_, i) => <div key={i} className="skeleton h-24" />)
            : cats.map((c) => {
                const I = categoryIcon(c.slug);
                return (
                  <Link key={c.id} href={`/search?category=${c.slug}`} className="card flex flex-col items-center gap-2 p-2.5 text-center hover:border-brand">
                    <span className="flex h-12 w-12 items-center justify-center rounded bg-brand-mint text-brand"><I size={24} strokeWidth={1.6} /></span>
                    <span className="text-xs font-medium leading-tight">{c.name}</span>
                  </Link>
                );
              })}
        </div>
      </section>

      {/* Nearby pharmacies */}
      <section className="mt-8" aria-labelledby="near">
        <div className="mb-3 flex items-end justify-between">
          <h2 id="near" className="text-lg font-bold">Pharmacies near you</h2>
          <Link href="/pharmacies" className="text-sm font-semibold text-brand hover:underline">See all</Link>
        </div>
        {!loc ? (
          <div className="card flex items-center justify-between gap-3 p-4 text-sm"><span>Select your location to see pharmacies that can deliver to you.</span><button className="btn-primary shrink-0" onClick={() => setModalOpen(true)}>Select location</button></div>
        ) : loading || !nearby ? (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-28" />)}</div>
        ) : nearby.pharmacies.length === 0 ? (
          <div className="card flex items-start gap-3 p-4"><Store className="mt-0.5 shrink-0 text-muted" size={20} /><div><p className="text-sm font-semibold">{nearby.message ?? 'We do not deliver to this location yet.'}</p><button className="mt-2 text-sm font-semibold text-brand hover:underline" onClick={() => setModalOpen(true)}>Try another location</button></div></div>
        ) : (
          <>
            {!nearby.serviceable && <p className="mb-2 text-sm text-muted">{nearby.message}</p>}
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{nearby.pharmacies.slice(0, 6).map((p) => <PharmacyCard key={p.id} p={p} />)}</div>
          </>
        )}
      </section>

      <ProductRow title="Healthcare Essentials" query="category=first-aid" href="/search?category=first-aid" />
      <ProductRow title="Popular Non-Prescription Products" query="rx=not_required" href="/search?rx=not_required" />
      <ProductRow title="Daily Wellness Products" query="category=vitamins-supplements" href="/search?category=vitamins-supplements" />
      <ProductRow title="Personal Care Essentials" query="category=personal-care" href="/search?category=personal-care" />

      {recent.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-bold">Recently Viewed</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">{recent.slice(0, 6).map((m) => <MedicineCard key={m.id} m={m} />)}</div>
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-bold">Previously Ordered</h2>
        <div className="card p-4 text-sm text-muted">
          {user ? 'You have no past orders yet. Ordering opens in an upcoming release.' : <>Log in to see products you have ordered before. <Link href="/login" className="font-semibold text-brand hover:underline">Login</Link></>}
        </div>
      </section>
    </>
  );
}
