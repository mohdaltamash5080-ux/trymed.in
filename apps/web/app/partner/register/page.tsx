'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Crosshair, MapPin } from 'lucide-react';
import { MAPS_KEY } from '@/lib/maps';
import { MapPicker } from '@/components/MapPicker';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/useRequireAuth';

const empty = {
  pharmacyName: '', ownerName: '', contactNumber: '', contactEmail: '', addressLine: '', locality: '', pincode: '', lat: '', lng: '',
  drugLicenceNumber: '', drugLicenceValidUntil: '', pharmacistName: '', pharmacistRegistrationNumber: '', gstin: '',
  bankAccountNumber: '', bankIfsc: '', opensAt: '09:00', closesAt: '22:00', deliveryRadiusM: '3000', deliveryMode: '',
};

// Defined at module level: a component declared inside the page is a new type on every render, which remounts the input and drops focus after each keystroke.
type K = keyof typeof empty;
function FieldInput({ k, label, f, set, errors, ...rest }: { k: K; label: string; f: typeof empty; set: (k: K) => (e: React.ChangeEvent<HTMLInputElement>) => void; errors: Record<string, string[]> } & React.InputHTMLAttributes<HTMLInputElement>) {
  const err = errors[k]?.[0];
  return (
    <div>
      <label htmlFor={k} className="text-sm font-medium">{label}</label>
      <input id={k} className={`input mt-1 ${err ? '!border-danger ring-1 ring-danger' : ''}`} value={f[k]} onChange={set(k)} aria-invalid={err ? true : undefined} aria-describedby={err ? `${k}-err` : undefined} {...rest} />
      {err && <p id={`${k}-err`} role="alert" className="mt-1 text-xs font-medium text-danger">{err}</p>}
    </div>
  );
}

export default function Register() {
  const { user } = useRequireAuth();
  const router = useRouter();
  const [f, setF] = useState(empty);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const set = (k: K) => (e: React.ChangeEvent<HTMLInputElement>) => { const v = e.target.value; setF((x) => ({ ...x, [k]: v })); setFieldErrors((x) => { if (!x[k]) return x; const n = { ...x }; delete n[k]; return n; }); };
  const [mapOpen, setMapOpen] = useState(false);
  const gps = () => navigator.geolocation?.getCurrentPosition((p) => setF((x) => ({ ...x, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) })), () => setError('Could not read your location. Enter coordinates manually.'));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setFieldErrors({}); setBusy(true);
    try {
      await api('/partner/register', { method: 'POST', body: JSON.stringify({
        ...f, lat: Number(f.lat), lng: Number(f.lng), deliveryRadiusM: Number(f.deliveryRadiusM),
        gstin: f.gstin || undefined, locality: f.locality || undefined, bankIfsc: f.bankIfsc.toUpperCase(),
      }) });
      router.push('/partner/dashboard');
    } catch (err: any) {
      const fe: Record<string, string[]> = err.fields ?? {};
      setFieldErrors(fe);
      const keys = Object.keys(fe);
      if (keys.length) {
        setError(`Please fix ${keys.length === 1 ? 'the highlighted field' : `the ${keys.length} highlighted fields`} below.`);
        // Bring the first wrong field into view and focus it so it is obvious where the problem is.
        setTimeout(() => { const el = document.getElementById(keys[0]); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.focus({ preventScroll: true }); }, 50);
      } else setError(err.message);
    } finally { setBusy(false); }
  };
  if (!user) return <div className="skeleton h-40" />;

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-5">
      <MapPicker open={mapOpen} title="Select store location" hint="Move the map so the pin is on your store's entrance." initial={f.lat && f.lng ? { lat: Number(f.lat), lng: Number(f.lng) } : null} onClose={() => setMapOpen(false)}
        onConfirm={(p) => { setMapOpen(false); setF((x) => ({ ...x, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6), addressLine: x.addressLine || p.line, locality: x.locality || p.locality, pincode: p.pincode || x.pincode })); setFieldErrors((x) => { const n = { ...x }; for (const k of ['lat', 'lng', 'addressLine', 'pincode']) delete n[k]; return n; }); }} />
      <h1 className="text-xl font-bold">Pharmacy partner application</h1>
      <section className="card grid gap-3 p-4 sm:grid-cols-2"><h2 className="font-bold sm:col-span-2">Store details</h2>
        <FieldInput f={f} set={set} errors={fieldErrors} k="pharmacyName" label="Pharmacy name" required /><FieldInput f={f} set={set} errors={fieldErrors} k="ownerName" label="Owner's name" required />
        <FieldInput f={f} set={set} errors={fieldErrors} k="contactNumber" label="Contact number (10 digits)" inputMode="numeric" maxLength={10} required /><FieldInput f={f} set={set} errors={fieldErrors} k="contactEmail" label="Email" type="email" required />
        <div className="sm:col-span-2"><FieldInput f={f} set={set} errors={fieldErrors} k="addressLine" label="Complete address" required /></div>
        <FieldInput f={f} set={set} errors={fieldErrors} k="locality" label="Locality" /><FieldInput f={f} set={set} errors={fieldErrors} k="pincode" label="PIN code" inputMode="numeric" maxLength={6} required />
        <FieldInput f={f} set={set} errors={fieldErrors} k="lat" label="Latitude" inputMode="decimal" required /><FieldInput f={f} set={set} errors={fieldErrors} k="lng" label="Longitude" inputMode="decimal" required />
        {MAPS_KEY && <button type="button" className="btn-primary sm:col-span-2" onClick={() => setMapOpen(true)}><MapPin size={16} /> Pin the store on the map (fills address, PIN and location)</button>}
        <button type="button" className="btn-outline sm:col-span-2" onClick={gps}><Crosshair size={16} /> Use my current location (stand inside the store)</button>
        <FieldInput f={f} set={set} errors={fieldErrors} k="opensAt" label="Opens at" type="time" required /><FieldInput f={f} set={set} errors={fieldErrors} k="closesAt" label="Closes at" type="time" required />
        <FieldInput f={f} set={set} errors={fieldErrors} k="deliveryRadiusM" label="Delivery radius (metres, 500–10000)" inputMode="numeric" required />
      </section>
      <fieldset className="card space-y-2 p-4" aria-describedby="dm-help">
        <legend className="px-1 font-bold">Who delivers your orders?</legend>
        <p id="dm-help" className="text-xs text-muted">You can change this later in Store settings. It applies to new orders only.</p>
        {([['trymed', 'Delivery managed by TryMed', 'TryMed delivery partners pick up and deliver your orders. TryMed keeps the delivery fee to pay them.'], ['store', 'Delivery managed by my store', 'Your own staff deliver. The delivery charge, where one applies, goes to your store, and customers see a "Delivery managed by store" badge. You collect any cash on delivery yourself.']] as const).map(([v, t, d]) => (
          <label key={v} className={`flex cursor-pointer gap-3 rounded border p-3 ${f.deliveryMode === v ? 'border-brand bg-brand-mint' : 'border-line'}`}>
            <input type="radio" name="deliveryMode" value={v} checked={f.deliveryMode === v} onChange={() => setF((x) => ({ ...x, deliveryMode: v }))} required className="mt-1" />
            <span><span className="block text-sm font-semibold">{t}</span><span className="block text-xs text-muted">{d}</span></span>
          </label>))}
        {fieldErrors.deliveryMode?.[0] && <p className="text-xs text-danger">{fieldErrors.deliveryMode[0]}</p>}
      </fieldset>
      <section className="card grid gap-3 p-4 sm:grid-cols-2"><h2 className="font-bold sm:col-span-2">Licence and pharmacist</h2>
        <FieldInput f={f} set={set} errors={fieldErrors} k="drugLicenceNumber" label="Drug licence number" required /><FieldInput f={f} set={set} errors={fieldErrors} k="drugLicenceValidUntil" label="Licence valid until" type="date" required />
        <FieldInput f={f} set={set} errors={fieldErrors} k="pharmacistName" label="Registered pharmacist name" required /><FieldInput f={f} set={set} errors={fieldErrors} k="pharmacistRegistrationNumber" label="Pharmacist registration number" required />
        <FieldInput f={f} set={set} errors={fieldErrors} k="gstin" label="GSTIN (if applicable)" maxLength={15} />
      </section>
      <section className="card grid gap-3 p-4 sm:grid-cols-2"><h2 className="font-bold sm:col-span-2">Settlement bank account</h2>
        <FieldInput f={f} set={set} errors={fieldErrors} k="bankAccountNumber" label="Account number" inputMode="numeric" required /><FieldInput f={f} set={set} errors={fieldErrors} k="bankIfsc" label="IFSC code" maxLength={11} required />
        <p className="text-xs text-muted sm:col-span-2">Stored encrypted. You will upload licence and registration documents on the next screen.</p>
      </section>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className="btn-primary" disabled={busy}>Submit application</button>
    </form>
  );
}
