'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useCart } from '@/lib/cart';
import { useLocation } from '@/lib/location';
import { rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { MapPin } from 'lucide-react';
import { MAPS_KEY } from '@/lib/maps';
import { MapPicker } from '@/components/MapPicker';

interface Addr { id: string; label: string; line1: string; pincode: string; isDefault: boolean; lat: number | null }

function Checkout() {
  const { user } = useRequireAuth();
  const sp = useSearchParams(); const router = useRouter();
  const { items, clearPharmacy } = useCart(); const { loc, setModalOpen } = useLocation();
  const pharmacyId = sp.get('pharmacy'); const quotationId = sp.get('quotation');
  const [addrs, setAddrs] = useState<Addr[] | null>(null); const [addressId, setAddressId] = useState('');
  const [refresh, setRefresh] = useState(0); const [preview, setPreview] = useState<any>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<'cod' | 'online'>('cod'); const [payCfg, setPayCfg] = useState<any>(null);
  const [form, setForm] = useState({ label: 'home', line1: '', pincode: '' }); const [adding, setAdding] = useState(false);
  const key = useMemo(() => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())), []);
  const lines = useMemo(() => items.filter((i) => i.pharmacyId === pharmacyId).map((i) => ({ medicineId: i.medicineId, quantity: i.qty })), [items, pharmacyId]);

  const loadAddrs = () => api<Addr[]>('/addresses').then((a) => { setAddrs(a); setAddressId((cur) => cur || (a.find((x) => x.isDefault && x.lat != null) ?? a.find((x) => x.lat != null))?.id || ''); });
  useEffect(() => { if (user) { loadAddrs().catch(() => setAddrs([])); api('/payments/config').then(setPayCfg).catch(() => setPayCfg({ available: false })); } }, [user]);

  const payload = useMemo(() => quotationId ? { addressId, quotationId, paymentMethod: method } : { addressId, pharmacyId, items: lines, paymentMethod: method }, [addressId, quotationId, pharmacyId, lines, method]);
  useEffect(() => {
    if (!addressId || (!quotationId && !lines.length)) { setPreview(null); return; }
    let off = false; setError('');
    api('/orders/preview', { method: 'POST', body: JSON.stringify(payload) }).then((p) => !off && setPreview(p)).catch((e) => { if (!off) { setPreview(null); setError(e.message); } });
    return () => { off = true; };
  }, [addressId, payload, quotationId, lines.length, refresh]);

  const place = async () => {
    setBusy(true); setError('');
    try {
      const o = await api('/orders', { method: 'POST', body: JSON.stringify({ ...payload, idempotencyKey: key, expectedDeliveryFeePaise: preview?.deliveryFeePaise }) });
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
  if (!quotationId && !lines.length) return <div className="card mx-auto max-w-md p-8 text-center text-sm">Nothing to check out. <a className="font-semibold text-brand" href="/cart">Back to cart</a></div>;
  return (
    <div className="mx-auto grid max-w-4xl gap-5 md:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <h1 className="text-xl font-bold">Checkout</h1>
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
        <section className="card p-4">
          <h2 className="font-bold">Payment</h2>
          <label className={`mt-2 flex cursor-pointer items-start gap-3 rounded border p-3 text-sm ${method === 'cod' ? 'border-brand' : 'border-line'}`}><input type="radio" name="pm" checked={method === 'cod'} onChange={() => setMethod('cod')} className="mt-1" /><span><b>Cash on delivery</b><br /><span className="text-muted">Pay the delivery partner when your medicines arrive.</span></span></label>
          {payCfg?.available && <label className={`mt-2 flex cursor-pointer items-start gap-3 rounded border p-3 text-sm ${method === 'online' ? 'border-brand' : 'border-line'}`}><input type="radio" name="pm" checked={method === 'online'} onChange={() => setMethod('online')} className="mt-1" /><span><b>Pay online</b> {payCfg.demo && <span className="ml-1 rounded bg-accent/15 px-1.5 text-[10px] font-bold text-accent-text">DEMO, no real money</span>}<br /><span className="text-muted">UPI, cards or net banking. {payCfg.demo ? 'This test environment uses a demonstration gateway.' : 'Secure payment by Razorpay.'} Stock is held for 15 minutes while you pay.</span></span></label>}
        </section>
      </div>
      <aside className="card h-fit p-4">
        <h2 className="font-bold">Order summary</h2>
        {!preview ? <p className="mt-2 text-sm text-muted">{addressId ? (error ? '' : 'Checking availability…') : 'Choose an address to see your total.'}</p> : (
          <>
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
        <button className="btn-primary mt-4 w-full" disabled={!preview || busy} onClick={place}>{busy ? 'Placing order…' : method === 'online' ? 'Continue to payment' : 'Place order'}</button>
      </aside>
    </div>
  );
}
export default function CheckoutPage() { return <Suspense><Checkout /></Suspense>; }
