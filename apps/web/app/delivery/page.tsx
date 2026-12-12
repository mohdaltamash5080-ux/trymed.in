'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bike, MapPin, Navigation, Store, Wallet } from 'lucide-react';
import { api } from '@/lib/api';
import { rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

const km = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
const DOCS: [string, string][] = [['identity', 'Identity proof'], ['driving_licence', 'Driving licence'], ['vehicle_rc', 'Vehicle RC (optional)'], ['profile_photo', 'Profile photo (optional)']];

// Module-level on purpose: a field component declared inside another component remounts on every keystroke and loses focus.
function DField({ id, label, fe, onChange, ...rest }: { id: string; label: string; fe: Record<string, string[]>; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'id'>) {
  const err = fe[id]?.[0];
  return (
    <label className="block text-sm">{label}
      <input id={`d-${id}`} className={`input mt-1 ${err ? '!border-danger ring-1 ring-danger' : ''}`} aria-invalid={err ? true : undefined} aria-describedby={err ? `d-${id}-err` : undefined} onChange={(e) => onChange(e.target.value)} {...rest} />
      {err && <span id={`d-${id}-err`} role="alert" className="mt-1 block text-xs font-medium text-danger">{err}</span>}
    </label>
  );
}

function Apply({ reload }: { reload: () => void }) {
  const [f, setF] = useState({ fullName: '', vehicleType: 'bike', vehicleNumber: '', licenceNumber: '', servicePincode: '' }); const [err, setErr] = useState(''); const [fe, setFe] = useState<Record<string, string[]>>({});
  const submit = async (e: React.FormEvent) => { e.preventDefault(); setErr(''); setFe({}); try { await api('/delivery/register', { method: 'POST', body: JSON.stringify({ ...f, vehicleNumber: f.vehicleNumber || undefined, licenceNumber: f.licenceNumber || undefined }) }); reload(); } catch (x: any) { const m: Record<string, string[]> = x.fields ?? {}; setFe(m); const k = Object.keys(m); if (k.length) { setErr('Please fix the highlighted field' + (k.length > 1 ? 's' : '') + '.'); setTimeout(() => { const el = document.getElementById('d-' + k[0]); el?.scrollIntoView({ block: 'center' }); el?.focus({ preventScroll: true }); }, 50); } else setErr(x.message); } };
  return (
    <form onSubmit={submit} className="card mx-auto max-w-md space-y-3 p-4">
      <h1 className="text-lg font-bold">Become a delivery partner</h1>
      <DField id="fullName" label="Full name" fe={fe} required value={f.fullName} onChange={(v) => setF({ ...f, fullName: v })} />
      <label className="block text-sm">Vehicle<select className="input mt-1" value={f.vehicleType} onChange={(e) => setF({ ...f, vehicleType: e.target.value })}><option value="bike">Motorbike</option><option value="scooter">Scooter</option><option value="bicycle">Bicycle</option></select></label>
      <DField id="vehicleNumber" label="Vehicle number" fe={fe} required={f.vehicleType !== 'bicycle'} value={f.vehicleNumber} onChange={(v) => setF({ ...f, vehicleNumber: v })} />
      <DField id="licenceNumber" label="Driving licence number" fe={fe} required={f.vehicleType !== 'bicycle'} value={f.licenceNumber} onChange={(v) => setF({ ...f, licenceNumber: v })} />
      <DField id="servicePincode" label="Area PIN code" fe={fe} required inputMode="numeric" maxLength={6} value={f.servicePincode} onChange={(v) => setF({ ...f, servicePincode: v.replace(/\D/g, '') })} />
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <button className="btn-primary w-full">Submit application</button>
    </form>
  );
}

function Pending({ me, reload }: { me: any; reload: () => void }) {
  const [err, setErr] = useState('');
  const up = async (kind: string, file?: File) => { if (!file) return; setErr(''); const fd = new FormData(); fd.append('kind', kind); fd.append('file', file); const r = await fetch('/api/delivery/documents', { method: 'POST', body: fd, credentials: 'include' }); if (!r.ok) setErr((await r.json().catch(() => ({}))).message || 'Upload failed'); else reload(); };
  return (
    <div className="card mx-auto max-w-md space-y-3 p-4">
      <h1 className="text-lg font-bold">Application {me.status.replace(/_/g, ' ')}</h1>
      {me.reviewNote && <p className="text-sm">Note from our team: {me.reviewNote}</p>}
      <p className="text-sm text-muted">You can go online once an administrator approves your application. Identity proof and a driving licence are required.</p>
      <ul className="space-y-2">{DOCS.map(([k, l]) => <li key={k} className="flex items-center justify-between gap-2 text-sm"><span>{l} {me.documents.includes(k) && <b className="text-brand">· uploaded</b>}</span><input type="file" aria-label={l} accept="image/png,image/jpeg,application/pdf" className="max-w-[50%] text-xs" onChange={(e) => up(k, e.target.files?.[0])} /></li>)}</ul>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
    </div>
  );
}

function Dashboard({ me, reload }: { me: any; reload: () => void }) {
  const [jobs, setJobs] = useState<any[]>([]); const [cur, setCur] = useState<any>(null); const [earn, setEarn] = useState<any>(null); const [cash, setCash] = useState<any>(null);
  const [err, setErr] = useState(''); const [otp, setOtp] = useState(''); const watch = useRef<number | null>(null);
  const refresh = useCallback(async () => {
    const c = await api('/delivery/current').catch(() => null); setCur(c?.orderId ? c : null);
    if (me.isOnline && !c?.orderId) setJobs(await api('/delivery/jobs').catch(() => [])); else setJobs([]);
    setEarn(await api('/delivery/earnings').catch(() => null)); setCash(await api('/delivery/cash').catch(() => null));
  }, [me.isOnline]);
  useEffect(() => { refresh(); const t = setInterval(refresh, 8000); return () => clearInterval(t); }, [refresh]);
  useEffect(() => { // share position while online
    if (!me.isOnline || !navigator.geolocation) return;
    watch.current = navigator.geolocation.watchPosition((p) => { api('/delivery/location', { method: 'POST', body: JSON.stringify({ lat: p.coords.latitude, lng: p.coords.longitude }) }).catch(() => {}); }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
    return () => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current); };
  }, [me.isOnline]);

  const run = async (fn: () => Promise<any>) => { setErr(''); try { await fn(); await refresh(); } catch (e: any) { setErr(e.message); } };
  const toggle = () => run(async () => {
    if (me.isOnline) await api('/delivery/online', { method: 'POST', body: JSON.stringify({ online: false }) });
    else { const pos: GeolocationPosition = await new Promise((res, rej) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(res, () => rej(new Error('Allow location access to go online.'))) : rej(new Error('Location is not available on this device.'))); await api('/delivery/online', { method: 'POST', body: JSON.stringify({ online: true, lat: pos.coords.latitude, lng: pos.coords.longitude }) }); }
    reload();
  });
  const step = (action: string) => run(() => api('/delivery/current/step', { method: 'POST', body: JSON.stringify({ action }) }));

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="card flex items-center justify-between p-4">
        <div><p className="font-bold">{me.fullName}{me.isDemo && <span className="ml-2 rounded bg-accent/15 px-1.5 text-[10px] font-bold text-accent-text">DEMO</span>}</p><p className="text-sm text-muted">{me.isOnline ? 'Online: receiving deliveries' : 'Offline'}</p></div>
        <button className={me.isOnline ? 'btn-outline' : 'btn-primary'} onClick={toggle}>{me.isOnline ? 'Go offline' : 'Go online'}</button>
      </div>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {cur ? (
        <section className="card space-y-3 p-4" aria-label="Current delivery">
          <h2 className="flex items-center gap-2 font-bold"><Bike size={18} className="text-brand" /> Current delivery · {cur.orderNumber}</h2>
          <div className="text-sm"><p className="flex gap-2"><Store size={16} className="mt-0.5 shrink-0 text-brand" /><span><b>Pick up:</b> {cur.pharmacyName}<br />{cur.pharmacyAddress}, {cur.pharmacyLocality}</span></p>
            <p className="mt-2 flex gap-2"><MapPin size={16} className="mt-0.5 shrink-0 text-brand" /><span><b>Deliver to:</b> {cur.customerFirstName}<br />{cur.dropAddress}</span></p></div>
          <a className="btn-outline w-full" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${cur.assignmentStatus === 'accepted' ? `${cur.pharmacyLat},${cur.pharmacyLng}` : `${cur.dropLat},${cur.dropLng}`}`}><Navigation size={16} /> Open directions</a>
          {cur.collectCash && <p className="rounded bg-accent/10 p-2 text-sm font-semibold">Collect cash: {rupees(cur.cashToCollectPaise)}</p>}
          {cur.assignmentStatus === 'accepted' && <div className="flex gap-2"><button className="btn-primary flex-1" onClick={() => step('pickup')}>Picked up from pharmacy</button><button className="btn-outline" onClick={() => confirm('Release this delivery?') && run(() => api('/delivery/current/release', { method: 'POST', body: '{}' }))}>Release</button></div>}
          {cur.assignmentStatus === 'picked_up' && <button className="btn-primary w-full" onClick={() => step('start')}>Start delivery</button>}
          {cur.assignmentStatus === 'out_for_delivery' && (
            <div className="space-y-2 border-t border-line pt-3">
              <label className="block text-sm font-semibold" htmlFor="otp">Customer's 4-digit delivery code</label>
              <div className="flex gap-2"><input id="otp" className="input !w-28 text-center text-lg tracking-widest" inputMode="numeric" maxLength={4} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} /><button className="btn-primary flex-1" disabled={otp.length !== 4} onClick={() => run(async () => { await api('/delivery/current/deliver', { method: 'POST', body: JSON.stringify({ otp }) }); setOtp(''); })}>Confirm delivery</button></div>
              <button className="text-sm font-semibold text-danger hover:underline" onClick={() => { const r = prompt('Why could the delivery not be completed?'); if (r && r.trim().length >= 3) run(() => api('/delivery/current/fail', { method: 'POST', body: JSON.stringify({ reason: r }) })); }}>Report failed delivery</button>
            </div>)}
        </section>
      ) : me.isOnline && (
        <section aria-label="Available deliveries"><h2 className="mb-2 font-bold">Available deliveries</h2>
          {jobs.length === 0 ? <p className="card p-4 text-sm text-muted">No deliveries near you right now. This list refreshes automatically.</p> : (
            <ul className="space-y-2">{jobs.map((j) => (
              <li key={j.orderId} className="card space-y-1 p-3 text-sm"><p className="font-semibold">{j.pharmacyName}</p>
                <p className="text-muted">{km(j.toPharmacyM)} to pharmacy · {km(j.toCustomerM)} to customer ({j.dropPincode})</p>
                <p><b>{rupees(j.earningPaise)}</b> earning{j.collectCash && <> · collect {rupees(j.cashToCollectPaise)} cash</>}</p>
                <button className="btn-primary mt-1 w-full" onClick={() => run(() => api(`/delivery/jobs/${j.orderId}/accept`, { method: 'POST', body: '{}' }))}>Accept delivery</button></li>))}</ul>)}
          <p className="mt-2 text-xs text-muted">Order contents are not shown to delivery partners.</p></section>)}
      {cash && cash.collectedPaise > 0 && <section className="card p-4 text-sm" aria-label="Cash to hand over"><h2 className="font-bold">Cash to hand over</h2><p className="mt-1">Collected on COD orders: <b>{rupees(cash.collectedPaise)}</b> · handed over: <b>{rupees(cash.depositedPaise)}</b></p><p className="mt-1 text-base">Still to hand over: <b>{rupees(cash.outstandingPaise)}</b></p><p className="mt-1 text-xs text-muted">Hand cash over as instructed by TRYMED. Finance records each hand-over here.</p></section>}
      {earn && <section className="card p-4" aria-label="Earnings"><h2 className="flex items-center gap-2 font-bold"><Wallet size={18} className="text-brand" /> Earnings</h2>
        <p className="mt-1 text-sm">Today: <b>{rupees(earn.today.paise)}</b> ({earn.today.trips} deliveries) · Last 7 days: <b>{rupees(earn.week.paise)}</b> ({earn.week.trips})</p>
        <p className="mt-1 text-xs text-muted">Your earning for a delivery depends on the value of the order: bigger orders pay more. Payouts are not automated yet.</p></section>}
    </div>
  );
}

export default function DeliveryHome() {
  const { user } = useRequireAuth(); const [me, setMe] = useState<any>(null);
  const load = useCallback(() => api('/delivery/me').then(setMe).catch(() => setMe({ registered: false })), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  if (!user || !me) return <div className="skeleton h-40" />;
  if (!me.registered) return <Apply reload={load} />;
  if (me.status !== 'approved') return <Pending me={me} reload={load} />;
  return <Dashboard me={me} reload={load} />;
}
