import type { Metadata } from 'next';
import { ReactNode } from 'react';
import { PartnerArea } from '@/components/PartnerArea';

// The pharmacy area installs as its own app ("TRYMED Partner") with its own icon and start page.
export const metadata: Metadata = { manifest: '/partner/manifest.webmanifest', title: { default: 'For pharmacies', template: '%s | Pharmacy partner' }, appleWebApp: { capable: true, title: 'TryMed Partner', statusBarStyle: 'default' }, icons: { apple: '/icons/partner-192.png' } };
export default function PartnerLayout({ children }: { children: ReactNode }) { return <PartnerArea>{children}</PartnerArea>; }
