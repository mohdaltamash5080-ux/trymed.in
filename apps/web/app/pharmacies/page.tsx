'use client';
import { Store } from 'lucide-react';
import { useLocation } from '@/lib/location';
import { PharmacyCard, PharmacyCardSkeleton } from '@/components/PharmacyCard';

export default function Pharmacies() {
  const { nearby, loading, loc, setModalOpen } = useLocation();
  return (
    <>
      <h1 className="mb-1 text-xl font-bold">Nearby pharmacies</h1>
      <p className="mb-4 text-sm text-muted">Only pharmacies whose delivery radius covers your location are listed. Delivery times are estimates.</p>
      {!loc ? <div className="card p-4 text-sm"><button className="btn-primary" onClick={() => setModalOpen(true)}>Select location</button></div>
        : loading || !nearby ? <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <PharmacyCardSkeleton key={i} />)}</div>
        : nearby.pharmacies.length === 0 ? <div className="card flex items-start gap-3 p-5"><Store className="text-muted" /><div><p className="font-semibold">{nearby.message}</p><button className="mt-2 text-sm font-semibold text-brand hover:underline" onClick={() => setModalOpen(true)}>Change location</button></div></div>
        : <>{!nearby.serviceable && <p className="mb-3 text-sm text-muted">{nearby.message}</p>}<div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{nearby.pharmacies.map((p, i) => <div key={p.id} className="rise min-w-0" style={{ ['--i' as any]: Math.min(i, 8) }}><PharmacyCard p={p} /></div>)}</div></>}
    </>
  );
}
