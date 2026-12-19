'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Star, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

interface Prompt { id: string; orderNumber: string; pharmacyName: string; partnerName: string | null }
const HIDE = ['/checkout', '/admin', '/partner', '/login', '/mfa', '/delivery', '/prescriptions/new'];
const WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

function Stars({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="mt-2 flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}, ${WORDS[n]}`} onClick={() => onChange(value === n ? 0 : n)} className="rounded p-0.5 active:scale-95">
          <Star size={30} className={n <= value ? 'fill-accent text-accent' : 'text-muted'} strokeWidth={1.75} aria-hidden />
        </button>
      ))}
      <span className="ml-2 text-sm text-muted" aria-live="polite">{WORDS[value]}</span>
    </div>
  );
}

/** After an order is delivered, asks the customer to rate the pharmacy and the delivery partner. */
export function RatingPrompt() {
  const path = usePathname(); const { user } = useAuth();
  const [p, setP] = useState<Prompt | null>(null); const [ps, setPs] = useState(0); const [ds, setDs] = useState(0);
  const [pc, setPc] = useState(''); const [dc, setDc] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [done, setDone] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const customer = !!user && user.role === 'customer';
  const blocked = HIDE.some((h) => path === h || path.startsWith(h + '/')) || /^\/orders\/[^/]+\/pay/.test(path);

  const check = useCallback(() => {
    if (!customer || blocked || p || done) return;
    // An empty answer arrives as {}, so only accept a real order (it must have an id and number)
    api<Prompt | null>('/orders/rating-prompt').then((r) => { if (r && r.id && r.orderNumber && r.pharmacyName && sessionStorage.getItem('trymed-rate-later') !== r.id) setP(r); }).catch(() => {});
  }, [customer, blocked, p, done]);
  useEffect(() => { const t = setTimeout(check, 1500); const f = () => { if (document.visibilityState === 'visible') check(); }; document.addEventListener('visibilitychange', f); return () => { clearTimeout(t); document.removeEventListener('visibilitychange', f); }; }, [check, path]);
  useEffect(() => { if (p) ref.current?.focus(); }, [p]);

  if (!p || blocked) return null;
  const later = () => { try { sessionStorage.setItem('trymed-rate-later', p.id); } catch {} setP(null); };
  const skip = async () => { try { await api(`/orders/${p.id}/rating/skip`, { method: 'POST' }); } catch {} setP(null); };
  const submit = async () => {
    if (!ps && !ds) { setErr('Tap a star to rate'); return; }
    setBusy(true); setErr('');
    try { await api(`/orders/${p.id}/rating`, { method: 'POST', body: JSON.stringify({ pharmacyStars: ps || undefined, deliveryStars: ds || undefined, pharmacyComment: pc || undefined, deliveryComment: dc || undefined }) }); setDone(true); setTimeout(() => setP(null), 1800); }
    catch (e: any) { setErr(e.message || 'Could not save your rating'); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" onKeyDown={(e) => e.key === 'Escape' && later()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="rate-title" className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 text-charcoal shadow-lift outline-none dark:bg-[#171D19] dark:text-[#E6EAE7]">
        {done ? (
          <p className="py-8 text-center font-semibold" role="status">Thank you. Your rating helps other customers.</p>
        ) : (<>
          <div className="flex items-start justify-between gap-3">
            <div><h2 id="rate-title" className="text-lg font-bold">How was your order?</h2><p className="text-sm text-muted">Order {p.orderNumber} was delivered.</p></div>
            <button onClick={later} aria-label="Close" className="rounded p-1 hover:bg-brand-mint"><X size={20} /></button>
          </div>
          <section className="mt-4"><h3 className="text-sm font-bold">Pharmacy: {p.pharmacyName}</h3>
            <Stars label={`Rate ${p.pharmacyName}`} value={ps} onChange={setPs} />
            <label className="sr-only" htmlFor="rc-p">Comment about the pharmacy</label><textarea id="rc-p" className="input mt-2 !h-auto" rows={2} maxLength={300} placeholder="Packing, correct medicines, service (optional)" value={pc} onChange={(e) => setPc(e.target.value)} />
          </section>
          {p.partnerName && <section className="mt-4"><h3 className="text-sm font-bold">Delivery partner: {p.partnerName}</h3>
            <Stars label={`Rate ${p.partnerName}, your delivery partner`} value={ds} onChange={setDs} />
            <label className="sr-only" htmlFor="rc-d">Comment about the delivery</label><textarea id="rc-d" className="input mt-2 !h-auto" rows={2} maxLength={300} placeholder="Politeness, speed, handling (optional)" value={dc} onChange={(e) => setDc(e.target.value)} />
          </section>}
          <p className="mt-3 text-xs text-muted">Your name is not shown with your rating. Please do not write phone numbers or health details.</p>
          {err && <p className="mt-2 text-sm text-danger" role="alert">{err}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button className="btn-primary" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Submit rating'}</button>
            <button className="btn-outline" onClick={later}>Not now</button>
            <button className="ml-auto text-xs text-muted underline" onClick={skip}>Don’t ask for this order</button>
          </div>
        </>)}
      </div>
    </div>
  );
}
