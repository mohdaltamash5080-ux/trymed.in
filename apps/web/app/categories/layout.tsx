import type { Metadata } from 'next';
import { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Medicine categories', description: 'Browse medicine categories on TryMed: fever and pain relief, cold and cough, vitamins, diabetes care and more.', alternates: { canonical: '/categories' } };

export default function Layout({ children }: { children: ReactNode }) { return <>{children}</>; }
