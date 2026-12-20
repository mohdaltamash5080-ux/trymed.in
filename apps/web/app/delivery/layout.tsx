import type { Metadata } from 'next';
import { ReactNode } from 'react';
import { DeliveryArea } from '@/components/DeliveryArea';

export const metadata: Metadata = { manifest: '/delivery/manifest.webmanifest', title: { default: 'For delivery partners', template: '%s | Delivery partner' }, appleWebApp: { capable: true, title: 'TryMed Delivery', statusBarStyle: 'default' }, icons: { apple: '/icons/delivery-192.png' } };
export default function DeliveryLayout({ children }: { children: ReactNode }) {
  return <DeliveryArea>{children}</DeliveryArea>;
}
