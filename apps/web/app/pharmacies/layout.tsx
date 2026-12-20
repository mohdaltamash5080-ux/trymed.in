import type { Metadata } from 'next';
import { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Nearby pharmacies', description: 'See licensed pharmacies near you that deliver, with delivery time estimates.', alternates: { canonical: '/pharmacies' } };

export default function Layout({ children }: { children: ReactNode }) { return <>{children}</>; }
