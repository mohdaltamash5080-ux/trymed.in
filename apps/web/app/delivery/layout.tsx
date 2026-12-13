import { ReactNode } from 'react';
import { AreaGuard } from '@/components/AreaGuard';

export default function DeliveryLayout({ children }: { children: ReactNode }) {
  return <AreaGuard area="delivery">{children}</AreaGuard>;
}
