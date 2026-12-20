import type { Metadata } from 'next';
import { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Search medicines', description: 'Search medicines and health products available at pharmacies near you.', alternates: { canonical: '/search' } };

export default function Layout({ children }: { children: ReactNode }) { return <>{children}</>; }
