import Link from 'next/link';
import { Logo } from './Logo';
import { InstallApp } from './InstallApp';

const cols: { title: string; links: [string, string][] }[] = [
  { title: 'Company', links: [['About TRYMED', 'about'], ['Become a Pharmacy Partner', '../partner'], ['Become a Delivery Partner', 'delivery-partner'], ['Contact Us', 'contact']] },
  { title: 'Help', links: [['Help Centre', 'help-centre'], ['FAQs', 'faqs'], ['Grievance Support', 'grievance']] },
  { title: 'Policies', links: [['Privacy Policy', '../privacy-policy'], ['Terms and Conditions', '../terms'], ['Refund and Cancellation Policy', 'refunds'], ['Shipping and Delivery Policy', 'shipping-delivery'], ['Prescription Policy', 'prescription-policy']] },
];

export function Footer() {
  return (
    <footer className="mt-12 bg-charcoal text-white/80">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo onDark />
          <p className="mt-3 text-sm font-semibold text-white">Medicines. Minutes away.</p>
          <p className="mt-1 text-sm">Your neighbourhood pharmacy, now online.</p>
          <div className="mt-3"><InstallApp /></div>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <h3 className="text-sm font-semibold text-white">{c.title}</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {c.links.map(([label, slug]) => <li key={slug}><Link className="hover:text-white hover:underline" href={slug.startsWith('../') ? `/${slug.slice(3)}` : `/info/${slug}`}>{label}</Link></li>)}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-7xl px-4 py-4 text-xs text-white/60">
          Medicines are supplied by licensed partner pharmacies. Prescription-only medicines are supplied only against a valid prescription verified by a registered pharmacist.
        </p>
      </div>
    </footer>
  );
}
