'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Camera, Clock, FileUp, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { distance } from '@/lib/format';
import { useLocation } from '@/lib/location';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { useCart } from '@/lib/cart';
import { DrawnTick, ProgressRing } from '@/components/motion';

/** POST a form and report upload progress (fetch cannot). Resolves with the parsed JSON body. */
function upload(url: string, fd: FormData, onProgress: (pct: number) => void) {
  return new Promise<{ ok: boolean; body: any }>((resolve, reject) => {
    const x = new XMLHttpRequest(); x.open('POST', url); x.withCredentials = true;
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    x.onload = () => { let body: any = {}; try { body = JSON.parse(x.responseText); } catch { /* not json */ } resolve({ ok: x.status >= 200 && x.status < 300, body }); };
    x.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'));
    x.send(fd);
  });
}

export default function NewPrescription() {
  const { user } = useRequireAuth();
  const router = useRouter(); const { nearby, loc, setModalOpen } = useLocation();
  const [files, setFiles] = useState<File[]>([]); const [patients, setPatients] = useState<any[]>([]);
  const [patientId, setPatientId] = useState(''); const [newName, setNewName] = useState(''); const [pharmacyId, setPharmacyId] = useState('');
  const [instructions, setInstructions] = useState(''); const [consent, setConsent] = useState(false);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [pct, setPct] = useState(0); const [sent, setSent] = useState(false);
  const eligible = (nearby?.pharmacies ?? []).filter((p) => p.pharmacistAvailable && p.openNow);
  // When every pharmacy is closed the prescription still goes to the nearest one with a pharmacist; it is checked when the shop opens, and delivery can be scheduled at checkout.
  const closedPick = eligible.length ? undefined : (nearby?.pharmacies ?? []).filter((p) => p.pharmacistAvailable).sort((a, b) => a.distanceMeters - b.distanceMeters)[0];
  const { clearRx } = useCart();
  const [fromCart, setFromCart] = useState<string | null>(null);
  // The prescription always goes to the nearest open pharmacy with a pharmacist on duty; the customer does not pick.
  useEffect(() => { setPharmacyId(eligible[0]?.id ?? closedPick?.id ?? ''); }, [eligible[0]?.id, closedPick?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Coming from checkout: list the medicines in the note and pre-select the cart's pharmacy.
  useEffect(() => { const sp = new URLSearchParams(window.location.search); if (sp.get('from') !== 'cart') return; const ph = sp.get('pharmacy'); const meds = sp.get('meds'); if (ph) setFromCart(ph); if (meds) setInstructions(`Medicines in this order: ${meds}`.slice(0, 500)); }, []);
  const chosen = eligible[0] ?? closedPick;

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
    if (!pharmacyId) return setError('Select your delivery location so we can find the nearest pharmacy.');
    if (!consent) return setError('Please give consent to share this prescription with the selected pharmacy.');
    setBusy(true); setPct(0); setSent(false);
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    fd.append('pharmacyId', pharmacyId); fd.append('consent', 'true'); fd.append('instructions', instructions);
    if (patientId) fd.append('patientId', patientId); else fd.append('patientName', user!.fullName);
    try {
      const res = await upload('/api/prescriptions', fd, setPct); const body = res.body;
      if (!res.ok) throw new Error(Array.isArray(body.message) ? body.message.join('. ') : body.message || 'Upload failed');
      setPct(100); setSent(true); await new Promise((r) => setTimeout(r, 900)); // let the tick finish drawing before leaving the page
      if (fromCart) router.push(`/checkout?pharmacy=${fromCart}&rx=${body.id}`); // back to checkout: place the order now, the pharmacist checks the prescription after
      else router.push(`/prescriptions/${body.id}`);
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
        <h2 className="font-bold">3. Where it goes</h2>
        <p className="text-xs text-muted">Your prescription goes to the nearest open pharmacy with a pharmacist on duty. If every pharmacy is closed, it goes to the nearest one and is checked when it opens. It is shared only with that one pharmacy.</p>
        {!loc ? <button type="button" className="btn-primary mt-2" onClick={() => setModalOpen(true)}>Select delivery location</button>
          : !nearby ? <div className="skeleton mt-2 h-14" />
          : !chosen ? <p className="mt-2 text-sm text-muted">{nearby.message ?? 'No pharmacy with a pharmacist on duty can deliver to you right now.'}</p>
          : <div className="card mt-2 p-3" data-testid="rx-pharmacy"><p className="text-xs text-muted">Nearest pharmacy</p><p className="font-semibold">{chosen.name}{chosen.isDemo && <span className="ml-1.5 text-[11px] font-normal text-muted">demo</span>}</p><p className="text-xs text-muted">{chosen.locality} · {distance(chosen.distanceMeters)} away</p>
            {!chosen.openNow && (
              <div className="mt-2 rounded border border-accent/40 bg-accent/10 p-2 text-sm" data-testid="rx-closed-note" role="status">
                <p className="flex items-center gap-1.5 font-semibold"><Clock size={15} aria-hidden /> {chosen.closedToday ? 'Closed today' : `Closed now, opens at ${chosen.opensAt}`}</p>
                <p className="mt-1 text-xs">Send your prescription now. The pharmacist checks it when the shop opens, and we notify you. After it is approved you can <b>schedule the delivery</b> for a time that suits you when you check out.</p>
              </div>)}
          </div>}
        <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>I consent to share this prescription and the patient's name with <b>{chosen?.name ?? 'the selected pharmacy'}</b> so its registered pharmacist can review it. It will not be shared with any other pharmacy.</span></label>
      </section>
      <p className="text-xs text-muted">Don't have a prescription? <Link href="/callback" className="font-semibold text-brand hover:underline">Request a pharmacist callback</Link>. A callback cannot replace a prescription that the law requires.</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {busy ? (
        <div className="card flex items-center gap-3 p-3 text-brand" role="status" aria-live="polite">
          {sent ? <DrawnTick size={44} /> : <span className="relative flex h-11 w-11 items-center justify-center"><ProgressRing pct={pct} /><span className="absolute text-[11px] font-bold tabular-nums">{pct}%</span></span>}
          <p className="text-sm font-semibold text-charcoal">{sent ? 'Uploaded. Sending it to the pharmacist.' : 'Uploading your prescription…'}</p>
        </div>
      ) : <button className="btn-primary">Submit for pharmacist review</button>}
    </form>
  );
}
