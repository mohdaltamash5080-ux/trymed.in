'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Clock, FileUp, Package, PauseCircle, PlayCircle } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/useRequireAuth';

const LABEL: Record<string, string> = { submitted: 'Application submitted', under_verification: 'Under verification', additional_documents_required: 'Additional documents required', approved: 'Approved', rejected: 'Rejected', suspended: 'Suspended' };
const KINDS: [string, string][] = [['drug_licence', 'Drug licence'], ['pharmacist_registration', 'Pharmacist registration'], ['business_registration', 'Business registration'], ['gst', 'GST certificate'], ['store_photo', 'Store photograph']];

export default function Dashboard() {
  const { user } = useRequireAuth();
  const [me, setMe] = useState<any>(null); const [ov, setOv] = useState<any>(null);
  const [none, setNone] = useState(false); const [error, setError] = useState(''); const [kind, setKind] = useState('drug_licence'); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const m = await api('/partner/me'); setMe(m);
      setOv(await api('/partner/overview'));
    } catch (e: any) { if (e instanceof ApiError && e.status === 403) setNone(true); else setError(e.message); }
  }, []);
  useEffect(() => { if (user) load(); }, [user, load]);

  const upload = async (file?: File) => {
    if (!file) return; setBusy(true); setError('');
    const fd = new FormData(); fd.append('kind', kind); fd.append('file', file);
    const res = await fetch('/api/partner/documents', { method: 'POST', body: fd, credentials: 'include' });
    if (!res.ok) { const b = await res.json().catch(() => ({})); setError(b.message || 'Upload failed'); } else await load();
    setBusy(false);
  };
  const toggle = async () => { try { await api('/partner/accepting', { method: 'PUT', body: JSON.stringify({ accepting: !me.pharmacy.acceptingOrders }) }); await load(); } catch (e: any) { setError(e.message); } };

  if (!user) return <div className="skeleton h-40" />;
  if (none) return <div className="card mx-auto max-w-md p-6 text-center"><p className="font-semibold">You do not have a pharmacy application yet.</p><Link href="/partner/register" className="btn-primary mt-3">Start application</Link></div>;
  if (!me) return error ? <p role="alert" className="text-danger">{error}</p> : <div className="skeleton h-40" />;
  const ph = me.pharmacy; const approved = ph.status === 'approved';
  const have = new Set(me.documents.filter((d: any) => !d.missing).map((d: any) => d.kind)); const lostDocs = me.documents.filter((d: any) => d.missing);
  const Stat = ({ label, value, note }: { label: string; value: any; note?: string }) => <div className="card p-3"><div className="text-2xl font-extrabold">{value}</div><div className="text-xs text-muted">{label}</div>{note && <div className="text-[11px] text-muted">{note}</div>}</div>;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-bold">{ph.name}</h1><p className="text-sm text-muted">{ph.locality} · {ph.pincode} · you are the {me.staffRole}{ph.isDemo ? ' · demonstration store' : ''}</p></div>
        {approved && <button onClick={toggle} className={ph.acceptingOrders ? 'btn-outline' : 'btn-primary'}>{ph.acceptingOrders ? <><PauseCircle size={16} /> Pause incoming orders</> : <><PlayCircle size={16} /> Resume orders</>}</button>}
      </div>

      <section className={`card flex gap-3 p-4 ${approved ? 'border-brand' : ''}`}>
        {approved ? <CheckCircle2 className="shrink-0 text-brand" /> : ph.status === 'rejected' || ph.status === 'suspended' ? <AlertTriangle className="shrink-0 text-danger" /> : <Clock className="shrink-0 text-accent-text" />}
        <div><p className="font-semibold">{LABEL[ph.status]}</p>
          {ph.reviewNote && <p className="mt-0.5 text-sm">Reviewer note: {ph.reviewNote}</p>}
          {!approved && <p className="mt-0.5 text-sm text-muted">Your store is not visible to customers and cannot receive orders until it is approved.</p>}
          {approved && !ph.acceptingOrders && <p className="mt-0.5 text-sm text-muted">Orders are paused. Customers cannot see your store.</p>}</div>
      </section>

      {!['approved', 'rejected', 'suspended'].includes(ph.status) && (
        <section className="card p-4">
          <h2 className="font-bold">Documents</h2>
          {lostDocs.length > 0 && <p role="alert" className="mt-2 rounded border border-danger/40 bg-danger/5 p-2.5 text-sm text-danger" data-testid="docs-lost">We lost {lostDocs.length === 1 ? 'one file' : `${lostDocs.length} files`} you uploaded earlier ({Array.from(new Set(lostDocs.map((d: any) => String(d.kind).replace(/_/g, ' ')))).join(', ')}) during a server update. Please upload {lostDocs.length === 1 ? 'it' : 'them'} again below. Sorry for the trouble.</p>}
          <p className="text-sm text-muted">A drug licence and pharmacist registration are required. PDF, JPG or PNG, up to 5 MB. Files are stored privately and shown only to trymed reviewers.</p>
          <ul className="mt-2 text-sm">{KINDS.map(([k, l]) => <li key={k} className="flex items-center gap-2 py-0.5">{have.has(k) ? <CheckCircle2 size={14} className="text-brand" /> : <span className="h-3.5 w-3.5 rounded-full border border-line" />}{l}</li>)}</ul>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="dk">Document type</label>
            <select id="dk" className="input !w-auto" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <label className={`btn-primary cursor-pointer ${busy ? 'opacity-50' : ''}`}><FileUp size={16} /> Upload file<input type="file" accept=".pdf,.jpg,.jpeg,.png" className="sr-only" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
          </div>
        </section>
      )}

      {ov && (
        <section aria-label="Overview">
          <h2 className="mb-2 font-bold">Overview</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Products available" value={ov.availableProducts} /><Stat label="Low stock (≤10)" value={ov.lowStock} /><Stat label="Out of stock" value={ov.outOfStock} />
          </div>
          <p className="mt-2 text-xs text-muted">Revenue, earnings and settlements appear here once payments are released. Prescription review and callbacks are for registered pharmacists only.</p>
        </section>
      )}
      <div className="flex flex-wrap gap-2 md:hidden">
        <Link href="/partner/inventory" className="btn-primary"><Package size={16} /> Inventory</Link>
        {approved && <Link href="/partner/store" className="btn-outline">Timings and delivery area</Link>}
        {approved && <><Link href="/partner/orders" className="btn-outline">Orders</Link>{user?.role === 'pharmacist' && <><Link href="/partner/prescriptions" className="btn-outline">Prescriptions</Link><Link href="/partner/callbacks" className="btn-outline">Callback requests</Link></>}<Link href="/partner/settlements" className="btn-outline">Settlements</Link></>}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
