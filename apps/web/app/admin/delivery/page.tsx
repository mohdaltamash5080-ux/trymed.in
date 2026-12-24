'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function AdminDelivery() {
  const { user } = useRequireAuth(); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const load = useCallback(() => api<any[]>('/admin/delivery-partners').then(setRows).catch((e) => setErr(e instanceof ApiError && e.status === 403 ? 'Administrator access required' : e.message)), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  const decide = async (id: string, decision: string) => { let note: string | undefined; if (decision !== 'approved') { note = prompt('Reason (required):') ?? ''; if (!note.trim()) return; } try { await api(`/admin/delivery-partners/${id}/decision`, { method: 'POST', body: JSON.stringify({ decision, note }) }); load(); } catch (e: any) { setErr(e.message); } };
  if (!user || !rows) return err ? <p role="alert" className="card p-5 text-danger">{err}</p> : <div className="skeleton h-40" />;
  return (
    <div className="space-y-3"><h1 className="text-lg font-bold">Delivery partners</h1>{err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {rows.length === 0 ? <p className="card p-4 text-sm text-muted">No applications yet.</p> : <ul className="space-y-2">{rows.map((r) => (
        <li key={r.id} className="card flex flex-wrap items-center justify-between gap-2 p-3 text-sm"><span><b>{r.fullName}</b>{r.isDemo && ' · demo'}<br /><span className="text-muted">{r.vehicleType} · PIN {r.servicePincode} · {r.status.replace(/_/g, ' ')} · {r.isOnline ? 'online' : 'offline'} · docs: {(r.documents ?? []).join(', ') || 'none'}<br />Agreement: {r.agreementSignedAt ? `signed by ${r.agreementSignedName} on ${new Date(r.agreementSignedAt).toLocaleDateString('en-IN')}` : r.agreementGrandfathered ? 'working before agreements began, not yet signed' : 'not signed yet'}</span></span>
          <span className="flex gap-2">{r.status !== 'approved' && <button className="btn-primary !h-9" onClick={() => decide(r.id, 'approved')}>Approve</button>}{r.status !== 'rejected' && r.status !== 'approved' && <button className="btn-outline !h-9 !border-danger !text-danger" onClick={() => decide(r.id, 'rejected')}>Reject</button>}{r.status === 'approved' && <button className="btn-outline !h-9 !border-danger !text-danger" onClick={() => decide(r.id, 'suspended')}>Suspend</button>}</span></li>))}</ul>}</div>
  );
}
