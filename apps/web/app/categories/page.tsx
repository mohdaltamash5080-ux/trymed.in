'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, Category } from '@/lib/api';
import { categoryIcon } from '@/components/icons';

export default function Categories() {
  const [cats, setCats] = useState<Category[] | null>(null);
  useEffect(() => { api<Category[]>('/categories').then(setCats).catch(() => setCats([])); }, []);
  return (
    <>
      <h1 className="mb-4 text-xl font-bold">All categories</h1>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {cats === null ? Array.from({ length: 16 }).map((_, i) => <div key={i} className="skeleton h-28" />) : cats.map((c) => {
          const I = categoryIcon(c.slug);
          return <Link key={c.id} href={`/search?category=${c.slug}`} className="card flex flex-col items-center gap-2 p-4 text-center hover:border-brand"><span className="flex h-14 w-14 items-center justify-center rounded bg-brand-mint text-brand"><I size={28} strokeWidth={1.6} /></span><span className="text-sm font-medium">{c.name}</span></Link>;
        })}
      </div>
    </>
  );
}
