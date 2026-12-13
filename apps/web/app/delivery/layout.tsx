import type { Metadata } from 'next';
import { ReactNode } from 'react';
import { DeliveryArea } from '@/components/DeliveryArea';

export const metadata: Metadata = { manifest: '/delivery/manifest.webmanifest', title: { default: 'TRYMED Delivery', template: '%s | TRYMED Delivery' }, appleWebApp: { capable: true, title: 'TRYMED Delivery', statusBarStyle: 'default' }, icons: { apple: '/icons/delivery-192.png' } };
export default function DeliveryLayout({ children }: { children: ReactNode }) {
  return <DeliveryArea>{children}</DeliveryArea>;
}
