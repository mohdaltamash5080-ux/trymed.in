'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { dateTime, TICKET_STATUS } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

const CATS: [string, string][] = [['order', 'An order'], ['payment_refund', 'Payment or refund'], ['delivery', 'Delivery'], ['prescription', 'A prescription'], ['account', 'My account'], ['other', 'Something else']];

function Support() {
  const { user } = useRequireAuth(); const router = useRouter(); const order = useSearchParams().get('order');
  const [rows, setRows] = useState<any[] | null>(null); const [f, setF] = useState({ category: order ? 'order' : 'other', subject: '', body: '' }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (user) api('/support/tickets').then(setRows).catch(() => setRows([])); }, [user]);
  const submit = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { const t = await api('/support/tickets', { method: 'POST', body: JSON.stringify({ ...f, orderId: order || undefined }) }); router.push(`/support/${t.id}`); } catch (x: any) { setErr(x.message); setBusy(false); } };
  if (!user) return <div className="skeleton h-40" />;
  return (
    <div className="mx-auto grid max-w-3xl gap-5 md:grid-cols-2">
      <form onSubmit={submit} className="card h-fit space-y-3 p-4"><h1 className="text-lg font-bold">Contact support</h1>
        {order && <p className="rounded bg-brand-mint p-2 text-xs text-brand">This request will be linked to your order.</p>}
        <label className="block text-sm">What is it about?<select className="input mt-1" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="block text-sm">Subject<input className="input mt-1" required minLength={3} maxLength={150} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></label>
        <label className="block text-sm">Details<textarea className="input mt-1 !h-28 py-2" required maxLength={2000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
        <p className="text-xs text-muted">For a medical emergency call 112. Support cannot give medical advice. Do not include card numbers or passwords.</p>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}<button className="btn-primary" disabled={busy}>Send</button></form>
      <section><h2 className="mb-2 font-bold">Your requests</h2>{rows === null ? <div className="skeleton h-16" /> : rows.length === 0 ? <p className="card p-4 text-sm text-muted">No requests yet.</p> : <ul className="space-y-2">{rows.map((t) => <li key={t.id}><Link href={`/support/${t.id}`} className="card block p-3 text-sm hover:border-brand"><b>{t.subject}</b><br /><span className="text-muted">{t.ticketNumber} · {TICKET_STATUS[t.status]} · {dateTime(t.updatedAt)}</span></Link></li>)}</ul>}</section>
    </div>
  );
}
export default function SupportPage() { return <Suspense><Support /></Suspense>; }
