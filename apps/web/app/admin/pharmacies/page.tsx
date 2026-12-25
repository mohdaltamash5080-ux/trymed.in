'use client';
import { useCallback, useEffect, useState } from 'react';
import { FileText, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/useRequireAuth';

const STATUSES = ['', 'submitted', 'under_verification', 'additional_documents_required', 'approved', 'rejected', 'suspended'];
const NEXT: Record<string, [string, string, boolean][]> = {
  submitted: [['start_review', 'Start review', false], ['request_documents', 'Request documents', true], ['reject', 'Reject', true]],
  under_verification: [['approve', 'Approve', false], ['request_documents', 'Request documents', true], ['reject', 'Reject', true]],
  additional_documents_required: [['start_review', 'Resume review', false], ['reject', 'Reject', true]],
  approved: [['suspend', 'Suspend', true]],
};

export default function AdminPharmacies() {
  const { user } = useRequireAuth();
  const [status, setStatus] = useState('submitted');
  const [rows, setRows] = useState<any[] | null>(null); const [sel, setSel] = useState<any>(null);
  const [error, setError] = useState(''); const [forbidden, setForbidden] = useState(false);

  const load = useCallback(() => api<any[]>(`/admin/pharmacies${status ? `?status=${status}` : ''}`).then(setRows).catch((e) => { if (e instanceof ApiError && e.status === 403) setForbidden(true); else setError(e.message); }), [status]);
  useEffect(() => { if (user) load(); }, [user, load]);
  const open = async (id: string) => { setError(''); setSel(await api(`/admin/pharmacies/${id}`)); };
  const decide = async (decision: string, needsNote: boolean) => {
    let note: string | undefined;
    if (needsNote) { note = prompt('Note for the applicant / audit log (required):') ?? ''; if (!note.trim()) return; }
    try { await api(`/admin/pharmacies/${sel.id}/decision`, { method: 'POST', body: JSON.stringify({ decision, note }) }); await open(sel.id); await load(); } catch (e: any) { setError(e.message); }
  };

  if (!user) return <div className="skeleton h-40" />;
  if (forbidden) return <div className="card mx-auto max-w-md p-6 text-center"><ShieldAlert className="mx-auto text-danger" /><p className="mt-2 font-semibold">Administrator access required</p></div>;
  return (
    <div className="grid gap-4 md:grid-cols-[320px_1fr]">
      <section>
        <h1 className="text-lg font-bold">Pharmacy verification</h1>
        <label htmlFor="st" className="sr-only">Status</label>
        <select id="st" className="input mt-2" value={status} onChange={(e) => setStatus(e.target.value)}>{STATUSES.map((s) => <option key={s} value={s}>{s ? s.replace(/_/g, ' ') : 'All statuses'}</option>)}</select>
        <ul className="mt-2 space-y-2">
          {rows === null ? <div className="skeleton h-16" /> : rows.length === 0 ? <li className="card p-4 text-sm text-muted">No applications with this status.</li> : rows.map((r) => (
            <li key={r.id}><button onClick={() => open(r.id)} className={`card w-full p-3 text-left hover:border-brand ${sel?.id === r.id ? 'border-brand' : ''}`}><div className="text-sm font-semibold">{r.name}</div><div className="text-xs text-muted">{r.locality} · {r.status.replace(/_/g, ' ')}{r.isDemo ? ' · demo' : ''}</div></button></li>))}
        </ul>
      </section>
      <section>
        {!sel ? <div className="card p-8 text-center text-sm text-muted">Select an application to review.</div> : (
          <div className="card space-y-4 p-4">
            <div><h2 className="text-lg font-bold">{sel.name}</h2><p className="text-sm text-muted">{sel.addressLine}, {sel.locality} {sel.pincode} · {sel.lat.toFixed(5)}, {sel.lng.toFixed(5)}</p><p className="mt-1 text-sm"><b>Status:</b> {sel.status.replace(/_/g, ' ')}{sel.reviewNote && ` — ${sel.reviewNote}`}</p></div>
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              <div><dt className="inline text-muted">Owner: </dt><dd className="inline">{sel.ownerName}</dd></div><div><dt className="inline text-muted">Contact: </dt><dd className="inline">{sel.contactNumber ?? '—'}</dd></div>
              <div><dt className="inline text-muted">GSTIN: </dt><dd className="inline">{sel.gstin ?? '—'}</dd></div><div><dt className="inline text-muted">Bank IFSC: </dt><dd className="inline">{sel.bankIfsc ?? '—'}</dd></div>
              <div><dt className="inline text-muted">Partner agreement: </dt><dd className="inline">{sel.agreementSignedAt ? `Signed by ${sel.agreementSignedName} on ${new Date(sel.agreementSignedAt).toLocaleDateString('en-IN')}` : sel.agreementGrandfathered ? 'Working before agreements began, not yet signed' : 'Not signed yet'}</dd></div><div><dt className="inline text-muted">Delivery: </dt><dd className="inline">{sel.deliveryMode === 'store' ? 'Managed by the store' : 'Managed by TryMed'}</dd></div><div><dt className="inline text-muted">Hours: </dt><dd className="inline">{sel.opensAt.slice(0, 5)}–{sel.closesAt.slice(0, 5)}</dd></div><div><dt className="inline text-muted">Radius: </dt><dd className="inline">{sel.deliveryRadiusM} m</dd></div>
            </dl>
            <div><h3 className="text-sm font-bold">Drug licence</h3>{sel.licences.map((l: any) => <p key={l.licenceNumber} className="text-sm">{l.licenceNumber} · valid until {l.validUntil}</p>)}</div>
            <div><h3 className="text-sm font-bold">Registered pharmacist</h3>{sel.pharmacists.map((p: any) => <p key={p.registrationNumber} className="text-sm">{p.name} · {p.registrationNumber}</p>)}</div>
            <div><h3 className="text-sm font-bold">Documents</h3>
              {sel.documents.length === 0 ? <p className="text-sm text-danger">No documents uploaded.</p> : <ul className="mt-1 space-y-1">{sel.documents.map((d: any) => <li key={d.id}>{d.missing
                ? <span className="inline-flex items-center gap-1.5 text-sm text-danger"><FileText size={14} />{d.kind.replace(/_/g, ' ')} — {d.originalName}: file lost, ask the pharmacy to upload it again</span>
                : <a className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline" target="_blank" rel="noopener noreferrer" href={`/api/admin/documents/${d.id}/file`}><FileText size={14} />{d.kind.replace(/_/g, ' ')} — {d.originalName}</a>}</li>)}</ul>}
              <p className="mt-1 text-xs text-muted">Each document view is recorded in the audit log.</p></div>
            {sel.isDemo && <p className="rounded bg-brand-mint p-2 text-xs text-brand">Demonstration record — fictional business.</p>}
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <div className="flex flex-wrap gap-2 border-t border-line pt-3">{(NEXT[sel.status] ?? []).map(([d, l, n]) => <button key={d} className={d === 'approve' ? 'btn-primary' : d === 'reject' || d === 'suspend' ? 'btn-outline !border-danger !text-danger' : 'btn-outline'} onClick={() => decide(d, n)}>{l}</button>)}{!(NEXT[sel.status] ?? []).length && <p className="text-sm text-muted">No further actions for this status.</p>}</div>
          </div>)}
      </section>
    </div>
  );
}
