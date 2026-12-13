'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { dateTime, ORDER_STATUS, whenLabel } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function PartnerOrders() {
  const { user } = useRequireAuth();
  const [rows, setRows] = useState<any[] | null>(null); const [error, setError] = useState('');
  const load = useCallback(() => api<any[]>('/partner/orders').then(setRows).catch((e) => { setRows([]); setError(e.message); }), []);
  useEffect(() => { if (user) { load(); const t = setInterval(load, 5000); return () => clearInterval(t); } }, [user, load]);
  // Orders that appear after the first load slide in and stay highlighted for a few seconds, so a busy pharmacist notices them.
  const seen = useRef<Set<string> | null>(null); const [fresh, setFresh] = useState<string[]>([]);
  useEffect(() => {
    if (!rows) return; const ids = rows.map((r) => r.id);
    if (seen.current === null) { seen.current = new Set(ids); return; }
    const added = ids.filter((i) => !seen.current!.has(i)); ids.forEach((i) => seen.current!.add(i));
    if (!added.length) return; setFresh((f) => [...f, ...added]);
    const t = setTimeout(() => setFresh((f) => f.filter((x) => !added.includes(x))), 9000); return () => clearTimeout(t);
  }, [rows]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const act = async (id: string, action: string) => {
    let note: string | undefined;
    if (action === 'reject') { const offered = rows?.find((r) => r.id === id)?.offerExpiresAt; note = prompt(offered ? 'Reason for declining (the order goes to the next nearest pharmacy):' : 'Reason for rejecting (shown to the customer):') ?? ''; if (!note.trim()) return; }
    setError(''); try { await api(`/partner/orders/${id}/action`, { method: 'POST', body: JSON.stringify({ action, note }) }); load(); } catch (e: any) { setError(e.message); }
  };
  if (!user) return <div className="skeleton h-40" />;
  const NEXT: Record<string, [string, string][]> = { placed: [['accept', 'Accept']], pharmacy_confirmed: [['packing', 'Start packing']], packing: [['ready', 'Mark ready for pickup']] };
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-lg font-bold">Orders</h1><Link href="/partner/dashboard" className="text-sm text-brand hover:underline">← Dashboard</Link>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      <ul className="mt-3 space-y-3">{rows === null ? <div className="skeleton h-24" /> : rows.length === 0 ? <li className="card p-8 text-center text-sm text-muted">No orders yet.</li> : rows.map((o) => (
        <li key={o.id} className={`card p-4 ${fresh.includes(o.id) ? 'new-order' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><div><b>{o.orderNumber}</b>{fresh.includes(o.id) && <span className="ok-pop ml-2 rounded bg-accent px-1.5 py-0.5 text-[11px] font-bold text-charcoal" role="status">New</span>} <span className="text-sm text-muted">· {o.customerFirstName} · PIN {o.deliveryPincode} · {dateTime(o.createdAt)}</span>{o.scheduledFor && <span className="ml-2 rounded bg-accent/15 px-2 py-0.5 text-xs font-bold text-charcoal">Scheduled for {whenLabel(o.scheduledFor)}</span>}</div><span className="text-sm font-bold text-brand">{ORDER_STATUS[o.status]}</span></div>
          {o.offerExpiresAt && (() => { const left = Math.max(0, Math.ceil((new Date(o.offerExpiresAt).getTime() - now) / 1000)); return <p className={`mt-2 rounded px-2 py-1 text-sm font-semibold ${left > 15 ? 'bg-accent/15 text-charcoal' : 'bg-danger/10 text-danger'}`} data-testid="offer-timer">{left > 0 ? `Accept within ${left} s or this order goes to the next nearest pharmacy.` : 'Time is up. This order is being passed to the next nearest pharmacy.'}</p>; })()}
          <ul className="mt-2 text-sm">{o.items.map((i: any, n: number) => <li key={n}>{i.name} × {i.quantity}</li>)}</ul>
          {o.status === 'prescription_review' && <p className="mt-2 rounded bg-accent/15 px-2 py-1 text-sm font-semibold text-charcoal">Waiting for your prescription check. Approve the prescription to confirm this order, or reject it to cancel and refund the customer.</p>}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-sm">{o.hasPrescription && (o.status === 'prescription_review' ? <Link href={`/partner/prescriptions?open=${o.prescriptionId}`} className="btn-primary !h-9" data-testid="check-rx">Check prescription</Link> : <span className="rounded bg-brand-mint px-1.5 py-0.5 text-xs font-semibold text-brand">Verified prescription</span>)}</span>
            <span className="flex gap-2">{(NEXT[o.status] ?? []).map(([a, l]) => <button key={a} className="btn-primary !h-9" onClick={() => act(o.id, a)}>{l}</button>)}{o.status === 'placed' && <button className="btn-outline !h-9 !border-danger !text-danger" onClick={() => act(o.id, 'reject')}>{o.offerExpiresAt ? 'Decline' : 'Reject'}</button>}</span></div>
        </li>))}</ul>
      <p className="mt-3 text-xs text-muted">Customer addresses and phone numbers are not shown here. A delivery partner collects each order for delivery.</p>
    </div>
  );
}
