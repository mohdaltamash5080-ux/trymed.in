import type { Metadata } from 'next';
import { ReactNode } from 'react';
import { PartnerArea } from '@/components/PartnerArea';

// The pharmacy area installs as its own app ("TRYMED Partner") with its own icon and start page.
export const metadata: Metadata = { manifest: '/partner/manifest.webmanifest', title: { default: 'TRYMED Partner', template: '%s | TRYMED Partner' }, appleWebApp: { capable: true, title: 'TRYMED Partner', statusBarStyle: 'default' }, icons: { apple: '/icons/partner-192.png' } };
export default function PartnerLayout({ children }: { children: ReactNode }) { return <PartnerArea>{children}</PartnerArea>; }
