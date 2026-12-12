'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PackageOpen } from 'lucide-react';
import { api } from '@/lib/api';
import { dateTime, ORDER_STATUS, rupees, whenLabel } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function Orders() {
  const { user } = useRequireAuth();
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => { if (user) api<any[]>('/orders').then(setRows).catch(() => setRows([])); }, [user]);
  if (!user) return <div className="skeleton h-40" />;
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-3 text-xl font-bold">Your orders</h1>
      {rows === null ? <div className="skeleton h-20" /> : rows.length === 0 ? (
        <div className="card flex flex-col items-center p-10 text-center"><PackageOpen size={32} className="text-muted" /><p className="mt-2 font-semibold">No orders yet</p><Link href="/search" className="btn-primary mt-4">Browse products</Link></div>
      ) : <ul className="space-y-2">{rows.map((o) => (
        <li key={o.id}><Link href={`/orders/${o.id}`} className="card flex items-center justify-between gap-3 p-3 hover:border-brand">
          <div><div className="text-sm font-semibold">{o.orderNumber} · {o.pharmacyName}</div><div className="text-xs text-muted">{o.scheduledFor ? `Scheduled: ${whenLabel(o.scheduledFor)}` : dateTime(o.createdAt)} · {o.itemCount} item(s)</div></div>
          <div className="text-right"><div className="font-bold">{rupees(o.totalPaise)}</div><div className={`text-xs font-semibold ${o.status === 'cancelled' ? 'text-danger' : 'text-brand'}`}>{ORDER_STATUS[o.status]}</div></div></Link></li>))}</ul>}
    </div>
  );
}
