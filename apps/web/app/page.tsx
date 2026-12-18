import type { Metadata } from 'next';
import HomePage from '@/components/HomePage';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: { absolute: 'TryMed (trymed.in) — Order medicines from pharmacies near you' },
  description: 'TryMed is an online pharmacy marketplace in India. Search medicines, choose a licensed pharmacy near you and get them delivered now or at a time you choose.',
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website', url: SITE_URL + '/', siteName: 'trymed.in', locale: 'en_IN',
    title: 'TryMed — Medicines. Minutes away.',
    description: 'Order medicines and healthcare products from licensed pharmacies near you.',
    images: [{ url: '/icons/icon-512.png', width: 512, height: 512, alt: 'TryMed logo' }],
  },
  twitter: { card: 'summary', title: 'TryMed — Medicines. Minutes away.', description: 'Order medicines and healthcare products from licensed pharmacies near you.', images: ['/icons/icon-512.png'] },
};

// Tells Google the site's name and logo. "trymed.in" is the preferred site name; the other spellings are accepted alternatives.
const jsonLd = [
  { '@context': 'https://schema.org', '@type': 'WebSite', '@id': SITE_URL + '/#website', url: SITE_URL + '/', name: 'trymed.in', alternateName: ['TryMed', 'trymed', 'TRYMED'], inLanguage: 'en-IN', publisher: { '@id': SITE_URL + '/#organization' } },
  { '@context': 'https://schema.org', '@type': 'Organization', '@id': SITE_URL + '/#organization', name: 'TryMed', alternateName: ['trymed.in', 'trymed', 'TRYMED'], url: SITE_URL + '/', logo: SITE_URL + '/icons/icon-512.png' },
];

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <HomePage />
    </>
  );
}
