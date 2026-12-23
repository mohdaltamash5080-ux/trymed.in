'use client';
import { DeliveryBadge } from '@/components/DeliveryBadge';
import { LoadError } from '@/components/LoadError';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Bell, Bike, Check, FileText, XCircle } from 'lucide-react';
import { DrawnTick } from '@/components/motion';
import { OrderTracking } from '@/components/OrderTracking';
import { api } from '@/lib/api';
import { dateTime, ORDER_STATUS, rupees, whenLabel } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { useCart } from '@/lib/cart';
import { PushToggle } from '@/components/PushToggle';
import { useRouter } from 'next/navigation';

function Detail() {
  const { user } = useRequireAuth();
  const { id } = useParams<{ id: string }>(); const placed = useSearchParams().get('placed');
  const [o, setO] = useState<any>(null); const [error, setError] = useState(''); const [note, setNote] = useState(''); const cart = useCart(); const router = useRouter();
  const load = useCallback(() => api(`/orders/${id}`).then(setO).catch((e) => setError(e.message)), [id]);
  const waitingOffer = o?.status === 'placed' && o?.dispatchMode === 'nearest';
  useEffect(() => { if (user) { load(); const t = setInterval(load, waitingOffer ? 4000 : 20000); return () => clearInterval(t); } }, [user, load, waitingOffer]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!waitingOffer) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [waitingOffer]);
  const cancel = async () => { if (!confirm(['packing', 'ready_for_pickup', 'delivery_assigned'].includes(o.status) ? 'The pharmacy has already started on this order. Cancel it anyway?' : 'Cancel this order?')) return; try { await api(`/orders/${id}/cancel`, { method: 'POST', body: JSON.stringify({}) }); load(); } catch (e: any) { setError(e.message); } };

  const again = async () => {
    setError(''); setNote('');
    try {
      const r = await api<any>(`/orders/${id}/reorder`);
      const ok = r.items.filter((i: any) => i.status === 'ok');
      for (const i of ok) { cart.add({ medicineId: i.medicineId, name: i.name, pharmacyId: r.pharmacyId, pharmacyName: r.pharmacyName, pricePaise: i.pricePaise, mrpPaise: i.mrpPaise, requiresPrescription: false }); cart.setQty(i.medicineId, i.quantity); }
      const skipped = r.items.filter((i: any) => i.status !== 'ok');
      if (!ok.length) return setError('None of these items can be reordered right now.' + (skipped.length ? ' ' + skipped.map((i: any) => `${i.name}: ${i.status === 'prescription' ? 'needs a prescription' : 'not available'}`).join('; ') + '.' : ''));
      if (skipped.length) { setNote(`Added ${ok.length} item(s) to your cart. Not added: ${skipped.map((i: any) => `${i.name} (${i.status === 'prescription' ? 'needs a prescription' : 'not available'})`).join(', ')}.`); return; }
      router.push('/cart');
    } catch (e: any) { setError(e.message); }
  };

  const [days, setDays] = useState('30'); const [rBusy, setRBusy] = useState(false);
  const setRefill = async () => { setRBusy(true); setError(''); try { await api(`/orders/${id}/refill`, { method: 'POST', body: JSON.stringify({ days: Number(days) }) }); await load(); } catch (e: any) { setError(e.message); } finally { setRBusy(false); } };
  const clearRefill = async () => { setRBusy(true); try { await api(`/orders/${id}/refill`, { method: 'DELETE' }); await load(); } catch (e: any) { setError(e.message); } finally { setRBusy(false); } };
  if (!user) return <div className="skeleton h-40" />;
  if (error && !o) return <LoadError message={error} what="order" backHref="/orders" backLabel="My orders" />;
  if (!o) return <div className="skeleton h-60" />;
  const cancelled = o.status === 'cancelled'; const refunding = ['refund_initiated', 'refunded'].includes(o.status); const failed = o.status === 'delivery_failed';
  const invoiceReady = ['pharmacy_confirmed', 'packing', 'ready_for_pickup', 'delivery_assigned', 'picked_up', 'out_for_delivery', 'delivered'].includes(o.status);
  const isRx = o.history.some((h: any) => h.status === 'prescription_review');
  const steps = [isRx ? 'prescription_review' : 'placed', 'pharmacy_confirmed', 'packing', 'ready_for_pickup', 'delivery_assigned', 'picked_up', 'out_for_delivery', 'delivered'];
  const reached = new Set(o.history.map((h: any) => h.status));
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {placed && <div role="status" className="ok-pop flex items-center gap-3 rounded border border-brand/30 bg-brand-mint p-3 text-brand"><DrawnTick size={44} className="shrink-0" /><div><p className="font-bold">Order placed</p><p className="text-sm font-medium">{o.status === 'prescription_review' ? 'The pharmacist will check your prescription next.' : 'The pharmacy will confirm it shortly.'}</p></div></div>}
      <div><h1 className="text-xl font-bold">Order {o.orderNumber}</h1><p className="text-sm text-muted">{o.pharmacyName} · {dateTime(o.createdAt)}</p><DeliveryBadge mode={o.deliveryMode} className="mt-1" />{o.scheduledFor && !['delivered', 'cancelled', 'refunded', 'refund_initiated'].includes(o.status) && <p className="mt-1 inline-block rounded bg-mint px-2 py-0.5 text-sm font-semibold text-brand-dark">Scheduled delivery: {whenLabel(o.scheduledFor)}</p>}</div>
      {!['delivered', 'cancelled', 'refunded', 'delivery_failed'].includes(o.status) && <PushToggle />}
      <section className="card p-4" aria-label="Order progress">
        {o.status === 'awaiting_payment' ? <div className="space-y-2"><p className="font-semibold">Waiting for payment</p><p className="text-sm text-muted">Your items are held for a short time. The pharmacy sees the order only after payment.</p><Link className="btn-primary" href={`/orders/${id}/pay`}>Pay now</Link></div>
          : refunding ? <div className="space-y-1"><p className="flex items-center gap-2 font-semibold text-danger"><XCircle size={18} /> Order cancelled{o.cancelReason ? `: ${o.cancelReason}` : ''}</p><p className="text-sm">{o.status === 'refunded' ? `Refund of ${rupees(o.totalPaise)} processed to your original payment method.` : `Refund of ${rupees(o.totalPaise)} initiated. It is processed to your original payment method, usually within 3 to 5 working days; your bank sets when it shows.`}</p></div>
          : failed ? <p className="flex items-center gap-2 font-semibold text-danger"><XCircle size={18} /> Delivery failed. Our support team will contact you about next steps{o.paymentMethod === 'online' ? ' and any refund' : ''}.</p>
          : cancelled ? <p className="flex items-center gap-2 font-semibold text-danger"><XCircle size={18} /> Order cancelled{o.cancelReason ? `: ${o.cancelReason}` : ''}</p> : (
          <ol aria-label="Order steps">{steps.map((s, n) => {
            const done = reached.has(s); const h = o.history.find((x: any) => x.status === s);
            const last = n === steps.length - 1; const nextDone = !last && reached.has(steps[n + 1]);
            const current = done && !nextDone && o.status !== 'delivered'; const riding = current && ['picked_up', 'out_for_delivery'].includes(s);
            return (
              <li key={s} className={`relative flex items-start gap-3 text-sm ${last ? '' : 'pb-5'} ${done ? '' : 'text-muted'}`} style={{ ['--i' as any]: n }} aria-current={current ? 'step' : undefined}>
                <span className={`relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${done ? `step-pop bg-brand text-white ${current ? 'step-pulse' : ''}` : 'border-2 border-line bg-white'}`}>{done && <Check size={14} strokeWidth={3} aria-hidden />}</span>
                {!last && (
                  <span className="absolute left-3 top-7 -ml-px h-[calc(100%-1.75rem)] w-0.5 rounded bg-line" aria-hidden>
                    {nextDone && <span className="seg-fill absolute inset-0 rounded bg-brand" />}
                    {riding && <span className="ride flex h-[18px] w-[18px] items-center justify-center rounded-full bg-white text-brand ring-1 ring-brand/30"><Bike size={12} /></span>}
                  </span>)}
                <span className="pt-0.5"><b>{ORDER_STATUS[s]}</b>{h && <span className="ml-2 text-xs text-muted">{dateTime(h.createdAt)}</span>}</span>
              </li>); })}</ol>)}
        {o.status === 'prescription_review' && <p role="status" className="mt-3 rounded border border-accent/40 bg-accent/10 p-2.5 text-sm" data-testid="rx-wait">A registered pharmacist at <b>{o.pharmacyName}</b> is checking your prescription. Once it is approved, your order is confirmed and sent for delivery. They may call you if they have a question, so please keep your phone nearby. If the prescription cannot be accepted, a cash order is cancelled and any online payment is refunded within 3 to 5 working days.</p>}
        {waitingOffer && (() => { const left = Math.max(0, Math.ceil((new Date(o.offerExpiresAt).getTime() - now) / 1000)); return (
          <p role="status" className="mt-3 rounded border border-accent/40 bg-accent/10 p-2.5 text-sm" data-testid="offer-wait">Waiting for <b>{o.pharmacyName}</b> to accept{left > 0 ? ` (${left} s)` : ''}. If they do not, your order moves to the next nearest pharmacy automatically.</p>); })()}
        {o.dispatchMode === 'nearest' && o.history.some((h: any) => /Sent to/.test(h.note ?? '')) && <ul className="mt-3 space-y-1 text-xs text-muted">{o.history.filter((h: any) => /Sent to/.test(h.note ?? '')).map((h: any, n: number) => <li key={n}>{dateTime(h.createdAt)}: {h.note}</li>)}</ul>}
        {!cancelled && !refunding && !failed && !['awaiting_payment', 'delivery_assigned', 'picked_up', 'out_for_delivery', 'delivered'].includes(o.status) && <p className="mt-3 text-xs text-muted">No delivery estimate is shown until a delivery partner is assigned.</p>}
      </section>
      {(o.deliveryMode === 'store' ? ['ready_for_pickup', 'out_for_delivery'] : ['delivery_assigned', 'picked_up', 'out_for_delivery']).includes(o.status) && <OrderTracking orderId={id} onStatus={load} />}
      <section className="card p-4"><h2 className="font-bold">Items</h2>
        <ul className="mt-2 divide-y divide-line text-sm">{o.items.map((i: any, n: number) => <li key={n} className="flex justify-between gap-2 py-1.5"><span>{i.name} × {i.quantity}{i.requiresPrescription && <span className="ml-1.5 rounded bg-danger/10 px-1 text-[10px] font-bold text-danger">Rx</span>}</span><span>{rupees(i.unitPricePaise * i.quantity)}</span></li>)}</ul>
        <dl className="mt-2 space-y-1 border-t border-line pt-2 text-sm">
          <div className="flex justify-between"><dt>Delivery fee</dt><dd>{o.deliveryFeePaise === 0 ? 'Free' : rupees(o.deliveryFeePaise)}</dd></div>
          <div className="flex justify-between"><dt>Platform fee</dt><dd>{rupees(o.platformFeePaise)}</dd></div>
          <div className="flex justify-between text-base font-extrabold"><dt>Total ({o.paymentMethod === 'cod' ? 'cash on delivery' : 'paid online'})</dt><dd>{rupees(o.totalPaise)}</dd></div>
        </dl></section>
      <section className="card p-4 text-sm"><h2 className="font-bold">Delivering to</h2><p className="mt-1">{o.deliveryAddress}</p></section>
      {invoiceReady && <div className="flex flex-wrap gap-2"><a className="btn-primary" href={`/api/orders/${id}/invoice.pdf`} download><FileText size={16} /> Download invoice (PDF)</a><a className="btn-outline" href={`/api/orders/${id}/invoice`} target="_blank" rel="noopener noreferrer">View online</a></div>}
      {['awaiting_payment', 'placed', 'pharmacy_confirmed', 'packing', 'ready_for_pickup', 'delivery_assigned'].includes(o.status) && <div className="space-y-1"><button className="btn-outline !border-danger !text-danger" onClick={cancel}>Cancel order</button><p className="text-xs text-muted">You can cancel until the delivery partner picks up your order.</p></div>}
      {o.status === 'delivered' && (
        <section className="card space-y-2 p-4" aria-label="Order again reminder" data-testid="refill">
          <h2 className="flex items-center gap-2 font-bold"><Bell size={18} className="text-brand" /> Remind me to order again</h2>
          {o.refill && !o.refill.sent ? (
            <><p className="text-sm">We will remind you on <b>{dateTime(o.refill.remindAt).split(',')[0]}</b>. You choose the date, so set it before your medicines run out.</p>
              <button className="btn-outline" disabled={rBusy} onClick={clearRefill}>Remove reminder</button></>
          ) : (
            <><p className="text-sm text-muted">{o.refill?.sent ? 'You were reminded. You can set another reminder.' : 'Pick when to be reminded. We do not know how long your medicines last, so choose based on your doctor\'s advice.'}</p>
              <div className="flex gap-2"><select className="input flex-1" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Remind me in">
                {[7, 14, 30, 45, 60, 90].map((d) => <option key={d} value={d}>In {d} days</option>)}</select>
                <button className="btn-primary" disabled={rBusy} onClick={setRefill} data-testid="refill-set">Set reminder</button></div></>)}
        </section>)}
      {!['awaiting_payment', 'cancelled', 'refund_initiated', 'refunded'].includes(o.status) && <div className="space-y-2"><button className="btn-outline" onClick={again}>Order again</button>{note && <p role="status" className="text-sm">{note} <Link className="font-semibold text-brand underline" href="/cart">Go to cart</Link></p>}</div>}
      <p className="text-sm"><Link className="font-semibold text-brand hover:underline" href={`/support?order=${id}`}>Need help with this order?</Link></p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
export default function OrderPage() { return <Suspense><Detail /></Suspense>; }
