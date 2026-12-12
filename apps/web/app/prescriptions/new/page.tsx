'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Camera, FileUp, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { distance } from '@/lib/format';
import { useLocation } from '@/lib/location';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { useCart } from '@/lib/cart';

export default function NewPrescription() {
  const { user } = useRequireAuth();
  const router = useRouter(); const { nearby, loc, setModalOpen } = useLocation();
  const [files, setFiles] = useState<File[]>([]); const [patients, setPatients] = useState<any[]>([]);
  const [patientId, setPatientId] = useState(''); const [newName, setNewName] = useState(''); const [pharmacyId, setPharmacyId] = useState('');
  const [instructions, setInstructions] = useState(''); const [consent, setConsent] = useState(false);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const eligible = (nearby?.pharmacies ?? []).filter((p) => p.pharmacistAvailable);
  const { clearRx } = useCart();
  const [fromCart, setFromCart] = useState<string | null>(null);
  useEffect(() => { if (fromCart && !pharmacyId && eligible.some((p) => p.id === fromCart)) setPharmacyId(fromCart); }, [fromCart, eligible.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // Coming from checkout: list the medicines in the note and pre-select the cart's pharmacy.
  useEffect(() => { const sp = new URLSearchParams(window.location.search); if (sp.get('from') !== 'cart') return; const ph = sp.get('pharmacy'); const meds = sp.get('meds'); if (ph) setFromCart(ph); if (meds) setInstructions(`Please quote these medicines: ${meds}`.slice(0, 500)); }, []);
  const chosen = eligible.find((p) => p.id === pharmacyId);

  useEffect(() => { if (user) api<any[]>('/patients').then(setPatients).catch(() => {}); }, [user]);
  const previews = files.map((f) => (f.type.startsWith('image/') ? URL.createObjectURL(f) : null));
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)));

  const add = (list: FileList | null) => {
    if (!list) return; setError('');
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!['image/jpeg', 'image/png', 'application/pdf'].includes(f.type)) { setError('Only JPG, PNG or PDF files are accepted.'); continue; }
      if (f.size > 5 * 1024 * 1024) { setError(`${f.name} is larger than 5 MB.`); continue; }
      if (next.length < 5) next.push(f);
    }
    setFiles(next);
  };
  const addPatient = async () => { if (!newName.trim()) return; try { const p = await api('/patients', { method: 'POST', body: JSON.stringify({ name: newName.trim() }) }); setPatients([...patients, p]); setPatientId(p.id); setNewName(''); } catch (e: any) { setError(e.message); } };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    if (!files.length) return setError('Add at least one prescription image or PDF.');
    if (!pharmacyId) return setError('Choose a pharmacy to review your prescription.');
    if (!consent) return setError('Please give consent to share this prescription with the selected pharmacy.');
    setBusy(true);
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    fd.append('pharmacyId', pharmacyId); fd.append('consent', 'true'); fd.append('instructions', instructions);
    if (patientId) fd.append('patientId', patientId); else fd.append('patientName', user!.fullName);
    try {
      const res = await fetch('/api/prescriptions', { method: 'POST', body: fd, credentials: 'include' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(Array.isArray(body.message) ? body.message.join('. ') : body.message || 'Upload failed');
      if (fromCart && fromCart === pharmacyId) clearRx(fromCart); // the prescription now carries these requests
      router.push(`/prescriptions/${body.id}`);
    } catch (err: any) { setError(err.message); setBusy(false); }
  };

  if (!user) return <div className="skeleton h-40" />;
  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl space-y-4">
      <div><h1 className="text-xl font-bold">Upload prescription</h1><p className="text-sm text-muted">A registered pharmacist reviews it, then sends you a quotation to approve. Nothing is dispensed until the prescription is verified.</p></div>
      <section className="card p-4">
        <h2 className="font-bold">1. Prescription files</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className="btn-primary cursor-pointer"><FileUp size={16} /> Choose files<input type="file" multiple accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ''; }} /></label>
          <label className="btn-outline cursor-pointer"><Camera size={16} /> Take photo<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ''; }} /></label>
        </div>
        <p className="mt-1 text-xs text-muted">JPG, PNG or PDF · up to 5 files · 5 MB each. Make sure the doctor's name, date and medicines are readable.</p>
        {files.length > 0 && <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{files.map((f, i) => (
          <li key={i} className="card relative overflow-hidden p-1.5 text-xs">
            {previews[i] ? <img src={previews[i]!} alt={`Preview of ${f.name}`} className="h-24 w-full rounded object-cover" /> : <div className="flex h-24 items-center justify-center rounded bg-brand-mint font-bold text-brand">PDF</div>}
            <div className="mt-1 truncate">{f.name}</div>
            <button type="button" aria-label={`Remove ${f.name}`} className="absolute right-1 top-1 rounded bg-white p-1 text-danger shadow-sm" onClick={() => setFiles(files.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
          </li>))}</ul>}
      </section>
      <section className="card p-4">
        <h2 className="font-bold">2. Who is this for?</h2>
        <label htmlFor="pt" className="sr-only">Patient</label>
        <select id="pt" className="input mt-2" value={patientId} onChange={(e) => setPatientId(e.target.value)}><option value="">Myself ({user.fullName})</option>{patients.map((p) => <option key={p.id} value={p.id}>{p.name}{p.relation ? ` (${p.relation})` : ''}</option>)}</select>
        <div className="mt-2 flex gap-2"><label className="sr-only" htmlFor="np">New family member name</label><input id="np" className="input" placeholder="Add a family member's name" value={newName} onChange={(e) => setNewName(e.target.value)} /><button type="button" className="btn-outline" onClick={addPatient}>Add</button></div>
        <label htmlFor="ins" className="mt-3 block text-sm font-medium">Instructions for the pharmacist (optional)</label>
        <textarea id="ins" className="input mt-1 h-20 py-2" maxLength={500} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. Please confirm the strength of the second medicine" />
      </section>
      <section className="card p-4">
        <h2 className="font-bold">3. Choose a pharmacy</h2>
        <p className="text-xs text-muted">Your prescription is shared only with the one pharmacy you choose.</p>
        {!loc ? <button type="button" className="btn-primary mt-2" onClick={() => setModalOpen(true)}>Select delivery location</button>
          : !nearby ? <div className="skeleton mt-2 h-14" />
          : eligible.length === 0 ? <p className="mt-2 text-sm text-muted">{nearby.message ?? 'No pharmacy with a pharmacist on duty can deliver to you right now.'}</p>
          : <ul className="mt-2 space-y-2">{eligible.map((p) => (
            <li key={p.id}><label className={`card flex cursor-pointer items-start gap-3 p-3 ${pharmacyId === p.id ? 'border-brand' : ''}`}><input type="radio" name="ph" className="mt-1" checked={pharmacyId === p.id} onChange={() => setPharmacyId(p.id)} />
              <span className="text-sm"><b>{p.name}</b>{p.isDemo && <span className="ml-1.5 text-[11px] text-muted">demo</span>}<br /><span className="text-xs text-muted">{p.locality} · {distance(p.distanceMeters)} · {p.openNow ? 'Open now' : `Opens ${p.opensAt}`}</span></span></label></li>))}</ul>}
        <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>I consent to share this prescription and the patient's name with <b>{chosen?.name ?? 'the selected pharmacy'}</b> so its registered pharmacist can review it. It will not be shared with any other pharmacy.</span></label>
      </section>
      <p className="text-xs text-muted">Don't have a prescription? <Link href="/callback" className="font-semibold text-brand hover:underline">Request a pharmacist callback</Link>. A callback cannot replace a prescription that the law requires.</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className="btn-primary" disabled={busy}>{busy ? 'Uploading…' : 'Submit for pharmacist review'}</button>
    </form>
  );
}
