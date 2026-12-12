'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PhoneCall } from 'lucide-react';
import { api } from '@/lib/api';
import { dateTime, } from '@/lib/format';
import { useLocation } from '@/lib/location';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function Callback() {
  const { user } = useRequireAuth();
  const { nearby, loc, setModalOpen } = useLocation();
  const [pharmacyId, setPharmacyId] = useState(''); const [concern, setConcern] = useState(''); const [phone, setPhone] = useState('');
  const [rows, setRows] = useState<any[]>([]); const [error, setError] = useState(''); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  const eligible = (nearby?.pharmacies ?? []).filter((p) => p.pharmacistAvailable);
  const load = () => api<any[]>('/callbacks').then(setRows).catch(() => {});
  useEffect(() => { if (user) { load(); if (user.mobile) setPhone(user.mobile.replace('+91', '')); } }, [user]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setOk(false); setBusy(true);
    try { await api('/callbacks', { method: 'POST', body: JSON.stringify({ pharmacyId, concern, phone }) }); setOk(true); setConcern(''); load(); } catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };
  if (!user) return <div className="skeleton h-40" />;
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div><h1 className="text-xl font-bold">I don't have a prescription</h1><p className="text-sm text-muted">Request a callback from a registered pharmacist at a nearby pharmacy.</p></div>
      <div className="rounded border border-danger/30 bg-danger/5 p-3 text-sm"><b>Emergency?</b> Call 112 or go to the nearest hospital now. Medicine delivery is not an emergency service.</div>
      <div className="rounded border border-line bg-white p-3 text-sm text-muted">A pharmacist can offer guidance on medicines that can legally be sold without a prescription. <b className="text-charcoal">A callback cannot replace a prescription</b> for prescription-only medicines. They will not be supplied until a valid prescription is verified. <Link href="/prescriptions/new" className="font-semibold text-brand hover:underline">Upload a prescription</Link></div>
      <form onSubmit={submit} className="card space-y-3 p-4">
        <div><span className="text-sm font-medium">Pharmacy</span>
          {!loc ? <button type="button" className="btn-primary mt-1 block" onClick={() => setModalOpen(true)}>Select delivery location</button>
            : eligible.length === 0 ? <p className="mt-1 text-sm text-muted">No pharmacist is available near you right now.</p>
            : <ul className="mt-1 space-y-1.5">{eligible.map((p) => <li key={p.id}><label className={`card flex cursor-pointer items-center gap-3 p-2.5 text-sm ${pharmacyId === p.id ? 'border-brand' : ''}`}><input type="radio" name="p" checked={pharmacyId === p.id} onChange={() => setPharmacyId(p.id)} /><span><b>{p.name}</b><br /><span className="text-xs text-muted">{p.locality} · pharmacist on duty</span></span></label></li>)}</ul>}</div>
        <div><label htmlFor="cn" className="text-sm font-medium">What would you like to talk about?</label><textarea id="cn" className="input mt-1 h-24 py-2" minLength={3} maxLength={500} value={concern} onChange={(e) => setConcern(e.target.value)} required placeholder="Describe what you need, e.g. a non-prescription product or a question about a medicine" /></div>
        <div><label htmlFor="ph" className="text-sm font-medium">Mobile number to call</label><div className="mt-1 flex"><span className="flex h-10 items-center rounded-l border border-r-0 border-line bg-black/[0.03] px-3 text-sm">+91</span><input id="ph" className="input rounded-l-none" inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} required /></div>
          <p className="mt-1 text-xs text-muted">Only the pharmacist handling your request sees this number. Number masking needs a telephony provider and is not set up yet.</p></div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}{ok && <p role="status" className="text-sm font-semibold text-brand">Request sent. The pharmacist will call you.</p>}
        <button className="btn-primary" disabled={busy || !pharmacyId}><PhoneCall size={16} /> Request callback</button>
      </form>
      {rows.length > 0 && <section><h2 className="mb-2 font-bold">Your requests</h2><ul className="space-y-2">{rows.map((r) => <li key={r.id} className="card p-3 text-sm"><div className="flex justify-between"><b>{r.pharmacyName}</b><span className="font-semibold capitalize text-brand">{r.status}</span></div><p className="text-muted">{r.concern}</p>{r.note && <p className="mt-1">Pharmacist note: {r.note}</p>}<p className="text-xs text-muted">{dateTime(r.createdAt)}</p></li>)}</ul></section>}
    </div>
  );
}
