import type { Metadata } from 'next';
import { ReactNode } from 'react';
import { AreaGuard } from '@/components/AreaGuard';
import { InstallApp } from '@/components/InstallApp';

export const metadata: Metadata = { manifest: '/delivery/manifest.webmanifest', title: { default: 'TRYMED Delivery', template: '%s | TRYMED Delivery' }, appleWebApp: { capable: true, title: 'TRYMED Delivery', statusBarStyle: 'default' }, icons: { apple: '/icons/delivery-192.png' } };
export default function DeliveryLayout({ children }: { children: ReactNode }) {
  return <AreaGuard area="delivery" publicPaths={['/delivery/login']}><div className="mb-3"><InstallApp tone="light" /></div>{children}</AreaGuard>;
}
