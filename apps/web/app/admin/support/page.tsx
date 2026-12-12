'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { Thread } from '@/components/Thread';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function AdminSupport() {
  const { user } = useRequireAuth(); const [status, setStatus] = useState('open'); const [rows, setRows] = useState<any[] | null>(null); const [sel, setSel] = useState<any>(null); const [err, setErr] = useState('');
  const load = useCallback(() => api<any[]>(`/admin/support/tickets${status ? `?status=${status}` : ''}`).then(setRows).catch((e) => setErr(e instanceof ApiError && e.status === 403 ? 'Administrator access required' : e.message)), [status]);
  useEffect(() => { if (user) load(); }, [user, load]);
  const open = async (id: string) => setSel(await api(`/admin/support/tickets/${id}`));
  const setSt = async (s: string) => { await api(`/admin/support/tickets/${sel.id}/status`, { method: 'POST', body: JSON.stringify({ status: s }) }); await open(sel.id); load(); };
  if (!user) return <div className="skeleton h-40" />;
  if (err && !rows) return <p role="alert" className="card p-5 text-danger">{err}</p>;
  return (
    <div className="grid gap-4 md:grid-cols-[320px_1fr]">
      <section><h1 className="text-lg font-bold">Support</h1><label htmlFor="ss" className="sr-only">Status</label>
        <select id="ss" className="input mt-2" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select>
        <ul className="mt-2 space-y-2">{rows === null ? <div className="skeleton h-16" /> : rows.length === 0 ? <li className="card p-4 text-sm text-muted">No tickets.</li> : rows.map((r) => <li key={r.id}><button onClick={() => open(r.id)} className={`card w-full p-3 text-left hover:border-brand ${sel?.id === r.id ? 'border-brand' : ''}`}><div className="text-sm font-semibold">{r.subject}</div><div className="text-xs text-muted">{r.ticketNumber} · {r.customerFirstName} · {r.category.replace('_', ' ')} · {r.status.replace('_', ' ')} · {dateTime(r.updatedAt)}</div></button></li>)}</ul></section>
      <section>{!sel ? <div className="card p-8 text-center text-sm text-muted">Select a ticket.</div> : <div className="card space-y-3 p-4"><div><h2 className="font-bold">{sel.subject}</h2><p className="text-xs text-muted">{sel.ticketNumber} · {sel.customerFirstName} · {sel.status.replace('_', ' ')}{sel.orderNumber && ` · order ${sel.orderNumber}`}</p></div>
        <Thread messages={sel.messages} closed={sel.status === 'closed'} staffView youLabel="Support" otherLabel={sel.customerFirstName} onSend={async (body) => { await api(`/admin/support/tickets/${sel.id}/reply`, { method: 'POST', body: JSON.stringify({ body }) }); await open(sel.id); load(); }} />
        <div className="flex gap-2 border-t border-line pt-3">{sel.status !== 'resolved' && sel.status !== 'closed' && <button className="btn-outline" onClick={() => setSt('resolved')}>Mark resolved</button>}{sel.status !== 'closed' && <button className="btn-outline" onClick={() => setSt('closed')}>Close</button>}</div></div>}</section>
    </div>
  );
}
