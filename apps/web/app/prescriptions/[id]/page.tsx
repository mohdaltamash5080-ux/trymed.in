'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { api } from '@/lib/api';
import { dateTime, RX_STATUS, rupees, opensLabel } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function PrescriptionDetail() {
  const { user } = useRequireAuth();
  const { id } = useParams<{ id: string }>(); const router = useRouter();
  const [d, setD] = useState<any>(null); const [error, setError] = useState(''); const [msg, setMsg] = useState(''); const [subs, setSubs] = useState(false); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(`/prescriptions/${id}`).then(setD).catch((e) => setError(e.message)), [id]);
  useEffect(() => { if (user) { load(); const t = setInterval(load, 20000); return () => clearInterval(t); } }, [user, load]);

  const send = async (e: React.FormEvent) => { e.preventDefault(); if (!msg.trim()) return; try { await api(`/prescriptions/${id}/messages`, { method: 'POST', body: JSON.stringify({ body: msg }) }); setMsg(''); load(); } catch (err: any) { setError(err.message); } };
  const respond = async (accept: boolean) => {
    setBusy(true); setError('');
    try { await api(`/quotations/${d.quotation.id}/respond`, { method: 'POST', body: JSON.stringify({ accept, acceptSubstitutes: subs }) }); if (accept) router.push(`/checkout?quotation=${d.quotation.id}`); else load(); }
    catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };

  if (!user) return <div className="skeleton h-40" />;
  if (error && !d) return <p role="alert" className="card p-5 text-danger">{error}</p>;
  if (!d) return <div className="skeleton h-60" />;
  const q = d.quotation; const open = ['awaiting_review', 'under_review', 'clarification_required'].includes(d.status);
  const hasSubs = q?.items.some((i: any) => i.isSubstitute);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h1 className="text-xl font-bold">Prescription for {d.patientName}</h1><p className="text-sm text-muted">Shared with {d.pharmacyName} · {dateTime(d.createdAt)}</p></div>
        <span key={d.status} className={`chip-swap rounded px-2.5 py-1 text-sm font-bold transition-colors ${d.status === 'approved' ? 'bg-brand-mint text-brand' : ['rejected', 'expired'].includes(d.status) ? 'bg-danger/10 text-danger' : 'bg-accent/15 text-accent-text'}`}>{RX_STATUS[d.status]}</span></div>
      {d.pharmacyOpensAt && <p className="rounded border border-accent/40 bg-accent/10 p-3 text-sm" role="status" data-testid="rx-closed-detail"><b>{d.pharmacyName} is closed now.</b> Its pharmacist will check your prescription {opensLabel(d.pharmacyOpensAt)}, and we will notify you. When you place an order you can schedule the delivery for a time that suits you.</p>}
      {d.status === 'clarification_required' && <p className="flex gap-2 rounded border border-accent/40 bg-accent/10 p-3 text-sm"><AlertTriangle size={18} className="shrink-0 text-accent-text" />The pharmacist needs more information. Reply below.</p>}
      {d.status === 'rejected' && <p className="rounded border border-danger/30 bg-danger/5 p-3 text-sm"><b>Not accepted.</b> {d.reviewNote}</p>}
      {d.status === 'approved' && d.validUntil && <p className="text-sm text-muted">Verified by the pharmacist. Valid until {d.validUntil}.</p>}

      <section className="card p-4"><h2 className="font-bold">Files</h2>
        <ul className="mt-1 text-sm">{d.documents.map((x: any) => <li key={x.id}><a className="font-semibold text-brand hover:underline" target="_blank" rel="noopener noreferrer" href={`/api/prescriptions/${id}/documents/${x.id}/file`}>{x.originalName}</a></li>)}</ul>
        {d.instructions && <p className="mt-2 text-sm text-muted">Your note: {d.instructions}</p>}</section>

      {q && (
        <section className="card border-brand p-4" aria-label="Quotation">
          <h2 className="font-bold">Quotation from {d.pharmacyName}</h2>
          <ul className="mt-2 divide-y divide-line text-sm">{q.items.map((i: any) => (
            <li key={i.id} className="py-2"><div className="flex justify-between gap-2"><span><b>{i.name}</b> {i.strength && i.strength !== '-' ? `· ${i.strength}` : ''} × {i.quantity}{i.isSubstitute && <span className="ml-2 rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-bold text-accent-text">Substitute</span>}</span><span className="font-bold">{rupees(i.unitPricePaise * i.quantity)}</span></div>
              {i.isSubstitute && <p className="mt-0.5 text-xs text-muted">{i.substituteNote}</p>}</li>))}</ul>
          <p className="mt-2 text-right font-extrabold">Items {rupees(q.totalPaise)}<span className="block text-xs font-normal text-muted">Delivery and platform fees are added at checkout.</span></p>
          {q.status === 'sent' && (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-muted">Valid until {dateTime(q.validUntil)}.</p>
              {hasSubs && <label className="flex items-start gap-2 rounded border border-accent/40 bg-accent/10 p-2 text-sm"><input type="checkbox" className="mt-1" checked={subs} onChange={(e) => setSubs(e.target.checked)} /><span>I have read and approve the substituted medicines marked above.</span></label>}
              <div className="flex gap-2"><button className="btn-primary" disabled={busy || (hasSubs && !subs)} onClick={() => respond(true)}>Approve and continue</button><button className="btn-outline" disabled={busy} onClick={() => respond(false)}>Decline</button></div>
            </div>)}
          {q.status === 'accepted' && <Link href={`/checkout?quotation=${q.id}`} className="btn-primary mt-3">Continue to checkout</Link>}
          {['rejected', 'expired'].includes(q.status) && <p className="mt-2 text-sm text-muted">This quotation is {q.status}. Message the pharmacist to ask for a new one.</p>}
          {q.status === 'ordered' && <p className="mt-2 text-sm text-brand">Ordered. <Link href="/orders" className="font-semibold underline">View orders</Link></p>}
        </section>)}

      <section className="card p-4"><h2 className="font-bold">Messages with the pharmacist</h2>
        {d.messages.length === 0 ? <p className="mt-1 text-sm text-muted">No messages yet.</p> : <ul className="mt-2 space-y-2">{d.messages.map((m: any) => (
          <li key={m.id} className={`max-w-[85%] rounded p-2 text-sm ${m.senderKind === 'customer' ? 'ml-auto bg-brand-mint' : 'bg-black/5'}`}>{m.body}<div className="text-[11px] text-muted">{m.senderKind === 'customer' ? 'You' : 'Pharmacist'} · {dateTime(m.createdAt)}</div></li>))}</ul>}
        {open && <form onSubmit={send} className="mt-3 flex gap-2"><label className="sr-only" htmlFor="m">Message</label><input id="m" className="input" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Write a message" maxLength={1000} /><button className="btn-primary">Send</button></form>}
      </section>
      <p className="text-xs text-muted">Emergency? Call 112 or go to the nearest hospital. Do not wait for a delivery.</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
