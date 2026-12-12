'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Crosshair } from 'lucide-react';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/useRequireAuth';

const empty = {
  pharmacyName: '', ownerName: '', contactNumber: '', contactEmail: '', addressLine: '', locality: '', pincode: '', lat: '', lng: '',
  drugLicenceNumber: '', drugLicenceValidUntil: '', pharmacistName: '', pharmacistRegistrationNumber: '', gstin: '',
  bankAccountNumber: '', bankIfsc: '', opensAt: '09:00', closesAt: '22:00', deliveryRadiusM: '3000',
};

export default function Register() {
  const { user } = useRequireAuth();
  const router = useRouter();
  const [f, setF] = useState(empty);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const gps = () => navigator.geolocation?.getCurrentPosition((p) => setF((x) => ({ ...x, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) })), () => setError('Could not read your location. Enter coordinates manually.'));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      await api('/partner/register', { method: 'POST', body: JSON.stringify({
        ...f, lat: Number(f.lat), lng: Number(f.lng), deliveryRadiusM: Number(f.deliveryRadiusM),
        gstin: f.gstin || undefined, locality: f.locality || undefined, bankIfsc: f.bankIfsc.toUpperCase(),
      }) });
      router.push('/partner/dashboard');
    } catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };
  if (!user) return <div className="skeleton h-40" />;

  const Field = ({ k, label, ...rest }: { k: keyof typeof empty; label: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
    <div><label htmlFor={k} className="text-sm font-medium">{label}</label><input id={k} className="input mt-1" value={f[k]} onChange={set(k)} {...rest} /></div>
  );
  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-xl font-bold">Pharmacy partner application</h1>
      <section className="card grid gap-3 p-4 sm:grid-cols-2"><h2 className="font-bold sm:col-span-2">Store details</h2>
        <Field k="pharmacyName" label="Pharmacy name" required /><Field k="ownerName" label="Owner's name" required />
        <Field k="contactNumber" label="Contact number (10 digits)" inputMode="numeric" maxLength={10} required /><Field k="contactEmail" label="Email" type="email" required />
        <div className="sm:col-span-2"><Field k="addressLine" label="Complete address" required /></div>
        <Field k="locality" label="Locality" /><Field k="pincode" label="PIN code" inputMode="numeric" maxLength={6} required />
        <Field k="lat" label="Latitude" inputMode="decimal" required /><Field k="lng" label="Longitude" inputMode="decimal" required />
        <button type="button" className="btn-outline sm:col-span-2" onClick={gps}><Crosshair size={16} /> Use my current location (stand inside the store)</button>
        <Field k="opensAt" label="Opens at" type="time" required /><Field k="closesAt" label="Closes at" type="time" required />
        <Field k="deliveryRadiusM" label="Delivery radius (metres, 500–10000)" inputMode="numeric" required />
      </section>
      <section className="card grid gap-3 p-4 sm:grid-cols-2"><h2 className="font-bold sm:col-span-2">Licence and pharmacist</h2>
        <Field k="drugLicenceNumber" label="Drug licence number" required /><Field k="drugLicenceValidUntil" label="Licence valid until" type="date" required />
        <Field k="pharmacistName" label="Registered pharmacist name" required /><Field k="pharmacistRegistrationNumber" label="Pharmacist registration number" required />
        <Field k="gstin" label="GSTIN (if applicable)" maxLength={15} />
      </section>
      <section className="card grid gap-3 p-4 sm:grid-cols-2"><h2 className="font-bold sm:col-span-2">Settlement bank account</h2>
        <Field k="bankAccountNumber" label="Account number" inputMode="numeric" required /><Field k="bankIfsc" label="IFSC code" maxLength={11} required />
        <p className="text-xs text-muted sm:col-span-2">Stored encrypted. You will upload licence and registration documents on the next screen.</p>
      </section>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className="btn-primary" disabled={busy}>Submit application</button>
    </form>
  );
}
