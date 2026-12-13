import { ReactNode } from 'react';
import { AreaGuard } from '@/components/AreaGuard';

export default function PartnerLayout({ children }: { children: ReactNode }) {
  return <AreaGuard area="partner" publicPaths={['/partner']}>{children}</AreaGuard>;
}
