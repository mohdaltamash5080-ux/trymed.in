import Link from 'next/link';
import { BarChart3, MapPin, Package, ShieldCheck, Truck, Wallet } from 'lucide-react';

const benefits = [
  { icon: MapPin, t: 'Reach nearby customers', d: 'Appear to people in your delivery radius who are looking for medicines.' },
  { icon: Package, t: 'Manage digital inventory', d: 'Pick products from the TRYMED catalogue, set how many you have, and keep stock up to date. CSV import and export included.' },
  { icon: ShieldCheck, t: 'Verified listing', d: 'Listed only after your drug licence and registered pharmacist are verified.' },
  { icon: Truck, t: 'Deliveries handled', d: 'Delivery partners collect orders from your store (arrives with the delivery release).' },
  { icon: Wallet, t: 'Earnings and settlements', d: 'Transparent settlement reports (arrives with the payments release).' },
  { icon: BarChart3, t: 'Sales reports', d: 'Track what sells in your neighbourhood (arrives with orders).' },
];

export default function Partner() {
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-extrabold">Become a trymed Pharmacy Partner</h1>
      <p className="mt-1 text-sm text-muted">For licensed pharmacies with a registered pharmacist on duty.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {benefits.map(({ icon: I, t, d }) => (
          <div key={t} className="card p-4"><span className="flex h-9 w-9 items-center justify-center rounded bg-brand-mint text-brand"><I size={18} /></span><h2 className="mt-2 text-sm font-bold">{t}</h2><p className="mt-1 text-sm text-muted">{d}</p></div>
        ))}
      </div>
      <section className="card mt-6 p-5">
        <h2 className="font-bold">What you will need</h2>
        <ul className="mt-2 list-inside list-disc space-y-1 text-sm">
          <li>Drug licence number, validity date and a copy of the licence</li>
          <li>Registered pharmacist's name, registration number and certificate</li>
          <li>GSTIN (if applicable) and bank account details for settlements</li>
          <li>Store location, opening hours and the radius you can deliver to</li>
        </ul>
        <p className="mt-3 text-xs text-muted">Applications are reviewed by trymed before any customer order can reach your store. Approval is not guaranteed and does not replace your own regulatory obligations.</p>
        <div className="mt-4 flex gap-2"><Link href="/partner/register" className="btn-primary">Start application</Link><Link href="/partner/dashboard" className="btn-outline">Partner dashboard</Link></div>
      </section>
    </div>
  );
}
