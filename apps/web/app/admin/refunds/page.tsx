'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { dateTime, rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function AdminRefunds() {
  const { user } = useRequireAuth(); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const load = useCallback(() => api<any[]>('/admin/refunds').then(setRows).catch((e) => setErr(e instanceof ApiError && e.status === 403 ? 'Administrator access required' : e.message)), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  const go = async (id: string) => { try { await api(`/admin/refunds/${id}/process`, { method: 'POST', body: '{}' }); load(); } catch (e: any) { setErr(e.message); } };
  if (!user || !rows) return err ? <p role="alert" className="card p-5 text-danger">{err}</p> : <div className="skeleton h-40" />;
  return (
    <div className="space-y-3"><h1 className="text-lg font-bold">Refunds</h1>{err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {rows.length === 0 ? <p className="card p-4 text-sm text-muted">No refunds.</p> : <ul className="space-y-2">{rows.map((r) => (
        <li key={r.id} className="card flex flex-wrap items-center justify-between gap-2 p-3 text-sm"><span><b>{r.orderNumber}</b> · {rupees(r.amountPaise)} · {r.status}<br /><span className="text-muted">{r.reason} · {dateTime(r.createdAt)} · {r.provider === 'demo' ? 'demo gateway' : 'Razorpay'}</span></span>
          {r.status === 'initiated' && <button className="btn-outline !h-9" onClick={() => go(r.id)}>{r.provider === 'demo' ? 'Mark processed' : 'Retry with provider'}</button>}</li>))}</ul>}</div>
  );
}
