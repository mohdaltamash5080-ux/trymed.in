'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { dateTime, RX_STATUS, rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

const FILTERS = ['', 'awaiting_review', 'under_review', 'clarification_required', 'approved', 'rejected', 'expired'];

export default function PharmacistRx() {
  const { user } = useRequireAuth();
  const [status, setStatus] = useState('');
  const [rows, setRows] = useState<any[] | null>(null); const [sel, setSel] = useState<any>(null);
  const [denied, setDenied] = useState(false); const [error, setError] = useState(''); const [msg, setMsg] = useState('');
  const [inv, setInv] = useState<any[]>([]); const [lines, setLines] = useState<{ medicineId: string; quantity: string; isSubstitute: boolean; substituteNote: string }[]>([]);

  const loadQueue = useCallback(() => api<any[]>(`/partner/prescriptions${status ? `?status=${status}` : ''}`).then(setRows).catch((e) => { if (e instanceof ApiError && e.status === 403) setDenied(true); else setError(e.message); }), [status]);
  useEffect(() => { if (user) loadQueue(); }, [user, loadQueue]);
  const open = async (id: string) => { setError(''); setLines([]); const d = await api(`/partner/prescriptions/${id}`); setSel({ ...d, id }); if (d.status === 'approved') api<any[]>('/partner/inventory').then(setInv); };
  useEffect(() => { if (!user) return; const id = new URLSearchParams(window.location.search).get('open'); if (id) open(id).catch((e) => setError(e.message)); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = async () => { await open(sel.id); await loadQueue(); };
  const decide = async (action: string, needsNote = false, extra: any = {}) => {
    let note: string | undefined;
    if (needsNote) { note = prompt(action === 'clarify' ? 'What do you need from the customer?' : 'Reason (shown to the customer):') ?? ''; if (!note.trim()) return; }
    try { await api(`/partner/prescriptions/${sel.id}/decision`, { method: 'POST', body: JSON.stringify({ action, note, ...extra }) }); await refresh(); } catch (e: any) { setError(e.message); }
  };
  const approve = () => { const v = sel.order?.waiting ? '' : prompt('Prescription valid until (YYYY-MM-DD). Leave blank for 30 days.', ''); if (v === null) return; decide('approve', false, v.trim() ? { validUntil: v.trim() } : {}); };
  const send = async (e: React.FormEvent) => { e.preventDefault(); if (!msg.trim()) return; try { await api(`/partner/prescriptions/${sel.id}/messages`, { method: 'POST', body: JSON.stringify({ body: msg }) }); setMsg(''); await open(sel.id); } catch (err: any) { setError(err.message); } };
  const sendQuote = async () => {
    setError('');
    try {
      await api(`/partner/prescriptions/${sel.id}/quotation`, { method: 'POST', body: JSON.stringify({ items: lines.filter((l) => l.medicineId).map((l) => ({ medicineId: l.medicineId, quantity: Number(l.quantity) || 1, isSubstitute: l.isSubstitute || undefined, substituteNote: l.isSubstitute ? l.substituteNote : undefined })) }) });
      setLines([]); await refresh();
    } catch (e: any) { setError(e.message); }
  };

  if (!user) return <div className="skeleton h-40" />;
  if (denied) return <div className="card mx-auto max-w-md p-6 text-center"><ShieldAlert className="mx-auto text-danger" /><p className="mt-2 font-semibold">Registered pharmacist access required</p><p className="mt-1 text-sm text-muted">Only a registered pharmacist of an approved pharmacy can review prescriptions.</p><Link href="/partner/dashboard" className="btn-outline mt-3">Back</Link></div>;
  const q = sel?.quotation;
  return (
    <div className="grid gap-4 md:grid-cols-[300px_1fr]">
      <section>
        <h1 className="text-lg font-bold">Prescriptions</h1><Link href="/partner/dashboard" className="text-sm text-brand hover:underline">← Dashboard</Link>
        <label htmlFor="rf" className="sr-only">Status</label>
        <select id="rf" className="input mt-2" value={status} onChange={(e) => setStatus(e.target.value)}>{FILTERS.map((s) => <option key={s} value={s}>{s ? RX_STATUS[s] : 'All'}</option>)}</select>
        <ul className="mt-2 space-y-2">{rows === null ? <div className="skeleton h-16" /> : rows.length === 0 ? <li className="card p-4 text-sm text-muted">Nothing here.</li> : rows.map((r) => (
          <li key={r.id}><button onClick={() => open(r.id)} className={`card w-full p-3 text-left hover:border-brand ${sel?.id === r.id ? 'border-brand' : ''}`}><div className="text-sm font-semibold">{r.patientName}</div><div className="text-xs text-muted">{RX_STATUS[r.status]} · {r.documentCount} file(s) · {dateTime(r.createdAt)}</div></button></li>))}</ul>
      </section>
      <section>
        {!sel ? <div className="card p-8 text-center text-sm text-muted">Select a prescription to review.</div> : (
          <div className="card space-y-4 p-4">
            <div><h2 className="text-lg font-bold">Patient: {sel.patientName}</h2><p className="text-sm"><b>{RX_STATUS[sel.status]}</b>{sel.validUntil && ` · valid until ${sel.validUntil}`}</p>{sel.instructions && <p className="mt-1 text-sm text-muted">Customer note: {sel.instructions}</p>}</div>
            {sel.order && (
              <div className="rounded border border-brand/30 bg-brand-mint/50 p-3 text-sm" data-testid="rx-order-box">
                <p className="font-semibold">Order {sel.order.orderNumber} · {rupees(sel.order.totalPaise)} · {sel.order.paymentMethod === 'cod' ? 'Cash on delivery' : sel.order.paymentStatus === 'paid' ? 'Paid online' : 'Online payment'}</p>
                <ul className="mt-1 list-disc pl-5">{sel.order.items.map((i: any, n: number) => <li key={n}>{i.name} × {i.quantity}</li>)}</ul>
                {sel.order.waiting ? (<>
                  <p className="mt-2 text-xs">Approve to confirm the order so it can be packed and delivered. If you reject, a cash order is cancelled and an online payment is refunded to the customer within 3 to 5 working days.</p>
                  <p className="mt-2">Customer: <b>{sel.order.customerName}</b>{sel.order.customerMobile ? <> · <a className="font-semibold text-brand underline" href={`tel:${sel.order.customerMobile}`}>Call {sel.order.customerMobile}</a></> : ' (no phone number on the account; use messages below)'}</p>
                  <p className="text-xs text-muted">Use the number only to ask about this prescription. It is shown while the order waits for your check, and each view is recorded.</p>
                </>) : <p className="mt-1 text-xs">Order status: {sel.order.status.replace(/_/g, ' ')}</p>}
              </div>)}
            <div className="grid gap-2 sm:grid-cols-2">{sel.documents.map((d: any) => { const src = `/api/prescriptions/${sel.id}/documents/${d.id}/file`; return (
              <a key={d.id} href={src} target="_blank" rel="noopener noreferrer" className="card block overflow-hidden p-1.5 text-xs">{d.mime.startsWith('image/') ? <img src={src} alt={`Prescription file ${d.originalName}`} className="max-h-64 w-full rounded object-contain" /> : <div className="flex h-24 items-center justify-center rounded bg-brand-mint font-bold text-brand">PDF</div>}<div className="mt-1 truncate font-semibold text-brand">Open {d.originalName}</div></a>); })}</div>
            <p className="text-xs text-muted">Each time you open a prescription file, the access is recorded. Check the doctor's details, date, and each medicine before approving. Do not approve a prescription you cannot verify.</p>
            <div className="flex flex-wrap gap-2 border-t border-line pt-3">
              {sel.status === 'awaiting_review' && !sel.order?.waiting && <button className="btn-primary" onClick={() => decide('start_review')}>Start review</button>}
              {(sel.status === 'under_review' || (sel.order?.waiting && ['awaiting_review', 'clarification_required'].includes(sel.status))) && <button className="btn-primary" onClick={approve}>{sel.order?.waiting ? 'Approve and confirm order' : 'Approve as valid'}</button>}
              {['awaiting_review', 'under_review'].includes(sel.status) && <button className="btn-outline" onClick={() => decide('clarify', true)}>Ask for clarification</button>}
              {['awaiting_review', 'under_review', 'clarification_required'].includes(sel.status) && <button className="btn-outline !border-danger !text-danger" onClick={() => decide('reject', true)}>{sel.order?.waiting ? 'Reject and cancel order' : 'Reject'}</button>}
            </div>
            <div><h3 className="text-sm font-bold">Messages</h3>{sel.messages.length === 0 ? <p className="text-sm text-muted">None yet.</p> : <ul className="mt-1 space-y-1.5">{sel.messages.map((m: any) => <li key={m.id} className={`max-w-[85%] rounded p-2 text-sm ${m.senderKind === 'pharmacist' ? 'ml-auto bg-brand-mint' : 'bg-black/5'}`}>{m.body}<div className="text-[11px] text-muted">{m.senderKind === 'pharmacist' ? 'You' : 'Customer'} · {dateTime(m.createdAt)}</div></li>)}</ul>}
              {['awaiting_review', 'under_review', 'clarification_required', 'approved'].includes(sel.status) && <form onSubmit={send} className="mt-2 flex gap-2"><label className="sr-only" htmlFor="pm">Message</label><input id="pm" className="input" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Message the customer" maxLength={1000} /><button className="btn-outline">Send</button></form>}</div>

            {sel.status === 'approved' && !sel.order && (
              <div className="border-t border-line pt-3"><h3 className="font-bold">Quotation</h3>
                {q && <p className="text-sm text-muted">Latest quotation: <b className="capitalize">{q.status}</b> · {rupees(q.totalPaise)}{q.items.some((i: any) => i.isSubstitute) && ' · includes substitutes'}</p>}
                <ul className="mt-2 space-y-2">{lines.map((l, i) => (
                  <li key={i} className="card grid gap-2 p-2 sm:grid-cols-[1fr_80px_auto]">
                    <select aria-label="Medicine" className="input" value={l.medicineId} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, medicineId: e.target.value } : x)))}><option value="">Choose from your inventory</option>{inv.filter((m) => m.isAvailable && m.quantity > 0).map((m) => <option key={m.id} value={m.medicineId}>{m.name} {m.strength && m.strength !== '-' ? `· ${m.strength}` : ''} ({m.quantity} in stock, {rupees(m.sellingPricePaise)})</option>)}</select>
                    <input aria-label="Quantity" className="input" inputMode="numeric" value={l.quantity} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value.replace(/\D/g, '') } : x)))} />
                    <button type="button" className="btn-ghost text-danger" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</button>
                    <label className="flex items-center gap-2 text-xs sm:col-span-3"><input type="checkbox" checked={l.isSubstitute} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, isSubstitute: e.target.checked } : x)))} />This is a substitute (the customer must approve it)</label>
                    {l.isSubstitute && <input aria-label="Substitution note" className="input sm:col-span-3" placeholder="Explain what is being substituted and why" value={l.substituteNote} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, substituteNote: e.target.value } : x)))} />}
                  </li>))}</ul>
                <div className="mt-2 flex gap-2"><button className="btn-outline" onClick={() => setLines([...lines, { medicineId: '', quantity: '1', isSubstitute: false, substituteNote: '' }])}>+ Add medicine</button>{lines.length > 0 && <button className="btn-primary" onClick={sendQuote}>Send quotation</button>}</div>
                <p className="mt-1 text-xs text-muted">Prices come from your inventory. Restricted products cannot be quoted.</p></div>)}
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          </div>)}
      </section>
    </div>
  );
}
