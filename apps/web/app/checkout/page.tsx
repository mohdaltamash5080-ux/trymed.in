'use client';
import { DeliveryBadge } from '@/components/DeliveryBadge';
import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { useLocation } from '@/lib/location';
import { opensLabel, rupees, slotLabel, whenLabel } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { FileText, MapPin } from 'lucide-react';
import { MAPS_KEY } from '@/lib/maps';
import { MapPicker } from '@/components/MapPicker';

interface Addr { id: string; label: string; line1: string; pincode: string; isDefault: boolean; lat: number | null }

function Checkout() {
  const { user } = useRequireAuth();
  const sp = useSearchParams(); const router = useRouter();
  const { items, clearPharmacy } = useCart(); const { loc, setModalOpen, nearby, etaMinutes, storesClosed } = useLocation();
  const pharmacyId = sp.get('pharmacy'); const quotationId = sp.get('quotation'); const rxId = sp.get('rx');
  const [rx, setRx] = useState<any>(null);
  const [addrs, setAddrs] = useState<Addr[] | null>(null); const [addressId, setAddressId] = useState('');
  const [refresh, setRefresh] = useState(0); const [preview, setPreview] = useState<any>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<'cod' | 'online'>('cod'); const [payCfg, setPayCfg] = useState<any>(null);
  const [form, setForm] = useState({ label: 'home', line1: '', pincode: '' }); const [adding, setAdding] = useState(false);
  const [when, setWhen] = useState<'now' | 'later'>('now'); const [slotDays, setSlotDays] = useState<{ date: string; slots: { startsAt: string; endsAt: string }[] }[] | null>(null); const [dayIdx, setDayIdx] = useState(0); const [slot, setSlot] = useState('');
  const key = useMemo(() => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())), []);
  // Prescription-only items cannot be bought directly: they go through a prescription and a pharmacist's quotation. The rest can be ordered now.
  const rxItems = useMemo(() => items.filter((i) => i.pharmacyId === pharmacyId && i.requiresPrescription), [items, pharmacyId]);
  // With a prescription attached, prescription medicines are ordered together with it and wait for the pharmacist's check after the order is placed.
  const rxOk = !!rx && ['awaiting_review', 'under_review', 'clarification_required', 'approved'].includes(rx.status);
  const lines = useMemo(() => items.filter((i) => i.pharmacyId === pharmacyId && (rxOk || !i.requiresPrescription)).map((i) => ({ medicineId: i.medicineId, quantity: i.qty })), [items, pharmacyId, rxOk]);
  const rxHref = `/prescriptions/new?from=cart&pharmacy=${pharmacyId ?? ''}&meds=${encodeURIComponent(rxItems.map((i) => `${i.name} x${i.qty}`).join(', '))}`;
  useEffect(() => { if (user && rxId) api(`/prescriptions/${rxId}`).then(setRx).catch(() => setRx(null)); }, [user, rxId]);
  const rxPanel = rxItems.length > 0 && (rxOk ? (
    <section className="card border-brand/30 p-4" aria-label="Prescription attached" data-testid="rx-attached">
      <h2 className="flex items-center gap-2 font-bold"><FileText size={18} className="text-brand" /> Prescription attached</h2>
      <p className="mt-1 text-sm">Patient {rx.patientName}. It goes only to <b>{rx.pharmacyName}</b>, the pharmacy you will order from.</p>
      <ul className="mt-2 list-disc pl-5 text-sm">{rxItems.map((i) => <li key={i.medicineId}>{i.name} × {i.qty}</li>)}</ul>
      <p className="mt-2 text-xs text-muted">Place your order now. A registered pharmacist checks the prescription, and the order is confirmed and sent for delivery once it is approved. The pharmacist may call you if there is a question. If the prescription cannot be accepted, a cash order is cancelled and an online payment is refunded within 3 to 5 working days.</p>
    </section>) : (
    <section className="card border-danger/30 p-4" aria-label="Prescription needed">
      <h2 className="flex items-center gap-2 font-bold"><FileText size={18} className="text-danger" /> Prescription needed</h2>
      <p className="mt-1 text-sm">{rxItems.length === 1 ? 'This medicine is' : 'These medicines are'} sold only against a valid prescription. Upload your prescription, then place your order. A registered pharmacist checks it, and the order goes out for delivery once it is approved.</p>
      <ul className="mt-2 list-disc pl-5 text-sm">{rxItems.map((i) => <li key={i.medicineId}>{i.name} × {i.qty}</li>)}</ul>
      <Link href={rxHref} className="btn-primary mt-3"><FileText size={16} /> Upload prescription</Link>
      {lines.length > 0 && <p className="mt-2 text-xs text-muted">The other items in your cart can be ordered now without it.</p>}
    </section>));

  const loadAddrs = () => api<Addr[]>('/addresses').then((a) => { setAddrs(a); setAddressId((cur) => cur || (a.find((x) => x.id === loc?.addressId && x.lat != null) ?? a.find((x) => x.isDefault && x.lat != null) ?? a.find((x) => x.lat != null))?.id || ''); });
  useEffect(() => { if (user) { loadAddrs().catch(() => setAddrs([])); api('/payments/config').then(setPayCfg).catch(() => setPayCfg({ available: false })); } }, [user]);

  // A prescription order is delivered by the pharmacy the prescription was shared with, so its delivery windows come from that pharmacy.
  const schedPharmacy = rxOk ? rx?.pharmacyId ?? preview?.pharmacyId ?? null : pharmacyId ?? preview?.pharmacyId ?? null;
  useEffect(() => {
    if (when !== 'later' || !schedPharmacy) return;
    api(`/orders/slots?pharmacyId=${schedPharmacy}`).then((r) => { setSlotDays(r.days); setDayIdx((i) => (r.days[i]?.slots.length ? i : Math.max(0, r.days.findIndex((d: any) => d.slots.length)))); }).catch((e) => setError(e.message));
  }, [when, schedPharmacy]);
  // A prescription or quotation order goes to one fixed pharmacy; any other order goes to the nearest open one.
  const fixedPharmacy = rxOk ? rx?.pharmacyId : quotationId ? preview?.pharmacyId : null;
  const fixedPh = fixedPharmacy ? nearby?.pharmacies.find((p) => p.id === fixedPharmacy) : undefined;
  const closed = fixedPharmacy ? !!fixedPh && !fixedPh.openNow : storesClosed;      // closed: only a scheduled delivery makes sense
  const eta = fixedPharmacy ? (fixedPh?.openNow ? fixedPh.estimatedDeliveryMinutes : null) : etaMinutes;
  useEffect(() => { if (closed) setWhen('later'); }, [closed]);
  const scheduledFor = when === 'later' && slot ? slot : undefined;
  // Delivered as soon as possible: the order goes to the pharmacy with the shortest delivery time, not necessarily the one the items were added from.
  const payload = useMemo(() => ({ ...(quotationId ? { addressId, quotationId, paymentMethod: method } : rxOk ? { addressId, items: lines, prescriptionId: rxId, paymentMethod: method } : { addressId, pharmacyId, items: lines, paymentMethod: method }), ...(scheduledFor ? { scheduledFor } : {}), ...(!quotationId && !rxOk && !scheduledFor ? { nearest: true } : {}) }), [addressId, quotationId, pharmacyId, lines, method, scheduledFor, rxOk, rxId]);
  useEffect(() => {
    if (!addressId || (!quotationId && !lines.length)) { setPreview(null); return; }
    let off = false; setError('');
    api('/orders/preview', { method: 'POST', body: JSON.stringify(payload) }).then((p) => !off && setPreview(p)).catch((e) => { if (!off) { setPreview(null); setError(e.message); } });
    return () => { off = true; };
  }, [addressId, payload, quotationId, lines.length, refresh]);

  const place = async () => {
    setBusy(true); setError('');
    try {
      const o = await api('/orders', { method: 'POST', body: JSON.stringify({ ...payload, idempotencyKey: key, expectedDeliveryFeePaise: preview?.deliveryFeePaise, ...(preview?.store ? { expectedItemsTotalPaise: preview.itemsTotalPaise } : {}) }) });
      if (pharmacyId) clearPharmacy(pharmacyId);
      if (o.payment) { try { sessionStorage.setItem(`pay:${o.id}`, JSON.stringify(o.payment)); } catch {} router.push(`/orders/${o.id}/pay`); }
      else router.push(`/orders/${o.id}?placed=1`);
    } catch (e: any) { setError(e.message); setBusy(false); if (e.status === 409) setRefresh((n) => n + 1); /* show the new fee and total */ }
  };
  const [mapOpen, setMapOpen] = useState(false); const [pin, setPin] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const addAddress = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    const pt = pin ?? loc; if (!pt) return setModalOpen(true);
    try { const a = await api('/addresses', { method: 'POST', body: JSON.stringify({ ...form, lat: pt.lat, lng: pt.lng }) }); setAdding(false); setPin(null); setForm({ label: 'home', line1: '', pincode: '' }); await loadAddrs(); setAddressId(a.id); } catch (err: any) { setError(err.message); }
  };

  if (!user) return <div className="skeleton h-40" />;
  if (!quotationId && !lines.length && rxItems.length) return <div className="mx-auto max-w-xl space-y-4"><h1 className="text-xl font-bold">Checkout</h1>{rxPanel}<a className="text-sm font-semibold text-brand hover:underline" href="/cart">Back to cart</a></div>;
  if (!quotationId && !lines.length) return <div className="card mx-auto max-w-md p-8 text-center text-sm">Nothing to check out. <a className="font-semibold text-brand" href="/cart">Back to cart</a></div>;
  return (
    <div className="mx-auto grid max-w-4xl gap-5 md:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <h1 className="text-xl font-bold">Checkout</h1>
        {rxPanel}
        <section className="card p-4">
          <h2 className="font-bold">Delivery address</h2>
          {addrs === null ? <div className="skeleton mt-2 h-12" /> : addrs.length === 0 && !adding ? <p className="mt-2 text-sm text-muted">Add an address to continue.</p> : (
            <ul className="mt-2 space-y-2">{addrs.map((a) => (
              <li key={a.id}><label className={`card flex cursor-pointer items-start gap-3 p-3 ${a.lat == null ? 'opacity-60' : ''} ${addressId === a.id ? 'border-brand' : ''}`}>
                <input type="radio" name="addr" className="mt-1" checked={addressId === a.id} disabled={a.lat == null} onChange={() => setAddressId(a.id)} />
                <span className="text-sm"><b className="capitalize">{a.label}</b><br />{a.line1}, {a.pincode}{a.lat == null && <span className="block text-xs text-danger">No map location saved. Add this address again with your location selected.</span>}</span></label></li>))}</ul>)}
          {adding ? (
            <form onSubmit={addAddress} className="mt-3 grid gap-2 sm:grid-cols-[100px_1fr_110px_auto]">
              <label className="sr-only" htmlFor="c-l">Label</label><select id="c-l" className="input" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })}><option value="home">Home</option><option value="work">Work</option><option value="other">Other</option></select>
              <label className="sr-only" htmlFor="c-a">Address</label><input id="c-a" className="input" placeholder="House, street, area" value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} required />
              <label className="sr-only" htmlFor="c-p">PIN code</label><input id="c-p" className="input" placeholder="PIN" inputMode="numeric" maxLength={6} value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '') })} required />
              <button className="btn-primary">Save</button>
              <div className="flex flex-wrap items-center gap-2 sm:col-span-4">
                {MAPS_KEY && <button type="button" className="btn-outline" onClick={() => setMapOpen(true)}><MapPin size={16} /> {pin ? 'Change pin on map' : 'Pin exact location on map'}</button>}
                <p className="text-xs text-muted">{pin ? `Pinned: ${pin.label}. The delivery partner navigates to this exact spot.` : loc ? `Pinned to ${loc.label}. ${MAPS_KEY ? 'Pin your exact doorstep for the best delivery.' : ''}` : 'Select your delivery location first.'}</p></div>
            </form>) : <button className="mt-3 text-sm font-semibold text-brand hover:underline" onClick={() => setAdding(true)}>+ Add a new address</button>}
        </section>
        <MapPicker open={mapOpen} initial={pin ?? loc} onClose={() => setMapOpen(false)} onConfirm={(p) => { setMapOpen(false); setPin({ lat: p.lat, lng: p.lng, label: p.locality || p.line.split(',')[0] || 'selected spot' }); setForm((f) => ({ ...f, line1: p.line || f.line1, pincode: p.pincode || f.pincode })); }} />
        <section className="card p-4" data-testid="delivery-time">
          <h2 className="font-bold">Delivery time</h2>
          {closed && <p className="mt-2 rounded border border-accent/40 bg-accent/10 p-2 text-sm" role="status" data-testid="closed-checkout">{rxOk && rx?.pharmacyOpensAt ? <><b>{rx.pharmacyName} is closed now</b> and opens {opensLabel(rx.pharmacyOpensAt)}. Its pharmacist checks your prescription then. Choose a delivery time below.</> : <><b>Stores are closed now.</b> Choose a time for your delivery when they are open.</>}</p>}
          {rxOk && <p className="mt-2 text-xs text-muted">The pharmacist checks the prescription first. A scheduled order is delivered in your window once it is approved, so choose a window a little after the shop opens.</p>}
          {!closed && <label className={`mt-2 flex cursor-pointer items-start gap-3 rounded border p-3 text-sm ${when === 'now' ? 'border-brand' : 'border-line'}`}><input type="radio" name="when" className="mt-1" checked={when === 'now'} onChange={() => { setWhen('now'); setSlot(''); }} /><span><b data-testid="eta-now">{eta ? `Delivery in ${eta} minutes` : 'As soon as possible'}</b><br /><span className="text-xs text-muted">Delivered as soon as the pharmacy has packed it and a delivery partner is free. When many people are ordering it can take longer and the delivery fee may be higher.</span></span></label>}
          <label className={`mt-2 flex cursor-pointer items-start gap-3 rounded border p-3 text-sm ${when === 'later' ? 'border-brand' : 'border-line'}`}><input type="radio" name="when" className="mt-1" checked={when === 'later'} onChange={() => setWhen('later')} /><span><b>Schedule for later</b><br /><span className="text-xs text-muted">Pick a one-hour window up to 2 days ahead. Scheduled orders pay the normal delivery fee, even in busy times.</span></span></label>
          {when === 'later' && (slotDays === null ? <div className="skeleton mt-3 h-16" /> : slotDays.every((d) => !d.slots.length) ? <p className="mt-3 text-sm text-muted">This pharmacy has no delivery windows open for booking right now. Choose “As soon as possible” instead.</p> : (
            <div className="mt-3">
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Delivery day">{slotDays.map((d, i) => (
                <button key={d.date} type="button" role="tab" aria-selected={dayIdx === i} disabled={!d.slots.length} onClick={() => { setDayIdx(i); setSlot(''); }} className={`rounded border px-3 py-1.5 text-sm ${dayIdx === i ? 'border-brand bg-mint font-semibold text-brand-dark' : 'border-line'} disabled:opacity-40`}>
                  {i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : new Date(d.date + 'T12:00:00+05:30').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</button>))}</div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Delivery window">{(slotDays[dayIdx]?.slots ?? []).map((sl) => (
                <button key={sl.startsAt} type="button" role="radio" aria-checked={slot === sl.startsAt} onClick={() => setSlot(sl.startsAt)} className={`rounded border px-2 py-2 text-sm ${slot === sl.startsAt ? 'border-brand bg-mint font-semibold text-brand-dark' : 'border-line'}`}>{slotLabel(sl.startsAt, sl.endsAt)}</button>))}</div>
              <p className="mt-2 text-xs text-muted">{slot ? `Your order will be delivered ${whenLabel(slot)}. You can cancel any time before the delivery partner picks it up.` : 'Choose a window.'}</p>
            </div>))}
        </section>
        <section className="card p-4">
          <h2 className="font-bold">Payment</h2>
          <label className={`mt-2 flex cursor-pointer items-start gap-3 rounded border p-3 text-sm ${method === 'cod' ? 'border-brand' : 'border-line'}`}><input type="radio" name="pm" checked={method === 'cod'} onChange={() => setMethod('cod')} className="mt-1" /><span><b>Cash on delivery</b><br /><span className="text-muted">Pay the delivery partner when your medicines arrive.</span></span></label>
          {payCfg?.available && <label className={`mt-2 flex cursor-pointer items-start gap-3 rounded border p-3 text-sm ${method === 'online' ? 'border-brand' : 'border-line'}`}><input type="radio" name="pm" checked={method === 'online'} onChange={() => setMethod('online')} className="mt-1" /><span><b>Pay online</b> {payCfg.demo && <span className="ml-1 rounded bg-accent/15 px-1.5 text-[10px] font-bold text-accent-text">DEMO, no real money</span>}<br /><span className="text-muted">UPI, cards or net banking. {payCfg.demo ? 'This test environment uses a demonstration gateway.' : 'Secure payment by Cashfree.'} Stock is held for 15 minutes while you pay.</span></span></label>}
        </section>
      </div>
      <aside className="card h-fit p-4">
        <h2 className="font-bold">Order summary</h2>
        {!preview ? (addressId && !error ? <div className="mt-3 space-y-2" aria-busy="true" aria-label="Checking availability"><div className="skeleton h-16" /><div className="skeleton h-4 w-2/3" /><div className="skeleton h-4 w-1/2" /><div className="skeleton h-4 w-3/5" /></div> : <p className="mt-2 text-sm text-muted">{addressId ? '' : 'Choose an address to see your total.'}</p>) : (
          <>
            {preview.deliveryMode === 'store' && <div className="mt-2 rounded border border-brand/30 bg-mint p-3 text-sm" data-testid="store-delivery-note"><DeliveryBadge mode="store" /><p className="mt-1 text-xs">This pharmacy delivers the order itself, so any delivery charge below goes to the pharmacy. You will get a delivery code to share only when you have your medicines.</p></div>}
            {preview.store && (
              <div className="mt-2 rounded border border-brand/30 bg-mint p-3 text-sm" data-testid="nearest-store">
                <p className="font-semibold text-brand-dark">Your order goes to {preview.store.name}</p>
                <p className="text-xs">{preview.store.locality ? preview.store.locality + ' · ' : ''}{preview.store.distanceMeters < 1000 ? `${preview.store.distanceMeters} m` : `${(preview.store.distanceMeters / 1000).toFixed(1)} km`} from you · about {preview.store.etaMinutes} min</p>
                <p className="mt-1 text-xs text-muted">It is the pharmacy that can reach you soonest with all your items. If it does not accept within {preview.store.offerSeconds} seconds, your order moves to the next nearest pharmacy. You pay no more than the total shown here.</p>
              </div>)}
            <ul className="mt-2 space-y-1 text-sm">{preview.items.map((i: any, n: number) => <li key={n} className="flex justify-between gap-2"><span className="truncate">{i.name} × {i.quantity}</span><span>{rupees(i.unitPricePaise * i.quantity)}</span></li>)}</ul>
            {preview.demandLevel && preview.demandLevel !== 'normal' && (
              <p role="status" className="mt-3 rounded border border-accent/40 bg-accent/10 p-2 text-xs text-charcoal">
                <b>{preview.demandLevel === 'very_busy' ? 'Very high demand right now.' : 'High demand right now.'}</b> Delivery may take about {preview.etaExtraMinutes} minutes longer{preview.deliveryFeePaise > preview.baseDeliveryFeePaise ? ` and the delivery fee is higher (${rupees(preview.deliveryFeePaise)} instead of ${rupees(preview.baseDeliveryFeePaise)})` : ''}. Medicine prices are not affected.
              </p>)}
            <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between"><dt>Items</dt><dd>{rupees(preview.itemsTotalPaise)}</dd></div>
              <div className="flex justify-between"><dt>Delivery fee{preview.demandLevel && preview.demandLevel !== 'normal' && preview.deliveryFeePaise > 0 ? ' (busy time)' : ''}</dt><dd>{preview.deliveryFeePaise === 0 ? 'Free' : rupees(preview.deliveryFeePaise)}</dd></div>
              <div className="flex justify-between"><dt>Platform fee</dt><dd>{rupees(preview.platformFeePaise)}</dd></div>
              <div className="flex justify-between border-t border-line pt-2 text-base font-extrabold"><dt>To pay</dt><dd>{rupees(preview.totalPaise)}</dd></div>
            </dl>
            <p className="mt-1 text-xs text-muted">Prices include applicable taxes. Free delivery above {rupees(preview.freeDeliveryAbovePaise)}.</p>
          </>)}
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
        <button className="btn-primary mt-4 w-full" disabled={!preview || busy || (when === 'later' && !slot)} onClick={place}>{busy ? 'Placing order…' : when === 'later' && !slot ? 'Choose a delivery window' : method === 'online' ? 'Continue to payment' : when === 'later' ? 'Schedule order' : 'Place order'}</button>
      </aside>
    </div>
  );
}
export default function CheckoutPage() { return <Suspense><Checkout /></Suspense>; }
