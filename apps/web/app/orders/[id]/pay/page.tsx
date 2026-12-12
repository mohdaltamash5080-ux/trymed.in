'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

declare global { interface Window { Cashfree?: any } }
const loadCashfree = () => new Promise<void>((res, rej) => { if (window.Cashfree) return res(); const s = document.createElement('script'); s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'; s.onload = () => res(); s.onerror = () => rej(new Error('Could not load the payment window')); document.body.appendChild(s); });

export default function Pay() {
  const { user } = useRequireAuth(); const { id } = useParams<{ id: string }>(); const router = useRouter();
  const [o, setO] = useState<any>(null); const [pay, setPay] = useState<any>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [cfg, setCfg] = useState<any>(null); const [left, setLeft] = useState<number | null>(null); const [phone, setPhone] = useState(''); const [needPhone, setNeedPhone] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (!user) return;
    api(`/orders/${id}`).then((d) => { setO(d); if (d.status !== 'awaiting_payment') router.replace(`/orders/${id}`); }).catch((e) => setError(e.message));
    api('/payments/config').then(setCfg).catch(() => setCfg({ demo: false }));
    try { const c = sessionStorage.getItem(`pay:${id}`); if (c) setPay(JSON.parse(c)); } catch {}
    // Coming back from the Cashfree page: ask the server (which asks Cashfree) whether it was paid.
    if (new URLSearchParams(window.location.search).get('cf')) api('/payments/verify', { method: 'POST', body: JSON.stringify({ orderId: id }) }).then((r) => { if (r.status === 'paid') done(); else setError(r.status === 'failed' ? 'The payment did not go through. You can try again.' : 'We have not received the payment yet. If money was deducted it will be confirmed shortly; you can also try again.'); }).catch(() => {});
  }, [user, id, router]);
  useEffect(() => { if (!o?.paymentExpiresAt) return; const t = setInterval(() => setLeft(Math.max(0, Math.floor((new Date(o.paymentExpiresAt).getTime() - Date.now()) / 1000))), 1000); return () => clearInterval(t); }, [o]);

  const ensure = async () => { if (pay) return pay; const p = await api(`/payments/orders/${id}/retry`, { method: 'POST', body: '{}' }); setPay(p); return p; };
  const done = () => { try { sessionStorage.removeItem(`pay:${id}`); } catch {} router.replace(`/orders/${id}?placed=1`); };

  const demo = async (outcome: 'success' | 'failure') => {
    setBusy(true); setError('');
    try { await ensure(); await api('/payments/demo/complete', { method: 'POST', body: JSON.stringify({ orderId: id, outcome }) }); if (outcome === 'success') done(); else { setPay(null); try { sessionStorage.removeItem(`pay:${id}`); } catch {} setError('The payment failed. You can try again.'); } }
    catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  const checkout = async () => {
    setBusy(true); setError('');
    try {
      const digits = phone.replace(/\D/g, '').slice(-10);
      if (needPhone && !/^[6-9]\d{9}$/.test(digits)) throw new Error('Enter a valid 10-digit mobile number');
      const p = pay?.paymentSessionId && !started.current ? pay : await api(`/payments/orders/${id}/retry`, { method: 'POST', body: JSON.stringify(needPhone ? { phone: digits } : {}) }); started.current = true; setPay(p); setNeedPhone(false);
      await loadCashfree();
      const cf = window.Cashfree({ mode: cfg.env === 'production' ? 'production' : 'sandbox' });
      const r = await cf.checkout({ paymentSessionId: p.paymentSessionId, redirectTarget: '_modal' });
      if (r?.error) { setError(r.error.message || 'The payment did not go through. You can try again.'); started.current = false; setBusy(false); return; }
      // Whatever the window says, the server asks Cashfree directly before the order is marked paid.
      const v = await api('/payments/verify', { method: 'POST', body: JSON.stringify({ orderId: id }) });
      if (v.status === 'paid') done(); else { setError(v.status === 'failed' ? 'The payment did not go through. You can try again.' : 'We have not received the payment yet. If money was deducted it will be confirmed shortly.'); setBusy(false); }
    } catch (e: any) { const ask = /10-digit/.test(e.message ?? '') && !needPhone; if (/10-digit/.test(e.message ?? '')) setNeedPhone(true); setError(ask ? '' : e.message); started.current = false; setBusy(false); }
  };

  // Online payment goes straight to the Cashfree window; the button below is only a fallback if the window is closed.
  const auto = useRef(false);
  useEffect(() => {
    if (auto.current || !user || !o || !cfg || cfg.demo || o.status !== 'awaiting_payment') return;
    if (new URLSearchParams(window.location.search).get('cf')) return;
    auto.current = true; checkout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, o, cfg]);

  if (!user || !o || !cfg) return error ? <p role="alert" className="card p-5 text-danger">{error}</p> : <div className="skeleton h-40" />;
  const isDemo = !!cfg.demo;
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-xl font-bold">Pay for order {o.orderNumber}</h1>
      <section className="card space-y-3 p-4">
        <p className="text-sm text-muted">{o.pharmacyName}</p>
        <p className="text-3xl font-extrabold">{rupees(o.totalPaise)}</p>
        {left != null && <p className="text-sm" role="timer">{left > 0 ? <>Complete payment within <b>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>. Your items are held until then.</> : <span className="text-danger">Time is up. This order will be cancelled.</span>}</p>}
        {isDemo ? (
          <div className="space-y-2 rounded border border-accent/40 bg-accent/5 p-3">
            <p className="text-sm font-semibold">Demonstration payment</p>
            <p className="text-xs text-muted">No real money moves. This stands in for the payment provider in this test environment.</p>
            <div className="flex gap-2"><button className="btn-primary" disabled={busy} onClick={() => demo('success')}>Simulate successful payment</button><button className="btn-outline" disabled={busy} onClick={() => demo('failure')}>Simulate failure</button></div>
          </div>
        ) : <>
          {needPhone && <label className="block text-sm"><span className="font-semibold">Mobile number</span><span className="block text-xs text-muted">The payment provider needs one to send your payment receipt.</span><input className="input mt-1" inputMode="numeric" autoComplete="tel" placeholder="10-digit mobile number" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>}
          <button className="btn-primary w-full" disabled={busy || left === 0} onClick={checkout}>{busy ? 'Opening payment…' : `Pay ${rupees(o.totalPaise)}`}</button>
        </>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <p className="flex items-center gap-1.5 text-xs text-muted"><ShieldCheck size={14} /> We never see or store your card or UPI details.</p>
      </section>
    </div>
  );
}
