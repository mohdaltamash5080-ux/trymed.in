'use client';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { dateTime, ORDER_STATUS, rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function AdminOrders() {
  const { user } = useRequireAuth(); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  useEffect(() => { if (!user) return; const l = () => api<any[]>('/admin/orders').then(setRows).catch((e) => setErr(e instanceof ApiError && e.status === 403 ? 'Administrator access required' : e.message)); l(); const t = setInterval(l, 10000); return () => clearInterval(t); }, [user]);
  if (!user || !rows) return err ? <p role="alert" className="card p-5 text-danger">{err}</p> : <div className="skeleton h-40" />;
  return (
    <div className="space-y-3"><h1 className="text-lg font-bold">Live orders</h1>
      <div className="card overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b border-line text-xs text-muted"><tr><th className="p-2">Order</th><th>Pharmacy</th><th>Status</th><th>Payment</th><th>Total</th><th>Placed</th></tr></thead>
        <tbody>{rows.map((o) => <tr key={o.id} className="border-b border-line last:border-0"><td className="p-2 font-semibold">{o.orderNumber}</td><td>{o.pharmacyName}</td><td>{ORDER_STATUS[o.status] ?? o.status}</td><td>{o.paymentMethod === 'cod' ? 'COD' : 'Online'} · {o.paymentStatus}</td><td>{rupees(o.totalPaise)}</td><td>{dateTime(o.createdAt)}</td></tr>)}</tbody></table></div></div>
  );
}
