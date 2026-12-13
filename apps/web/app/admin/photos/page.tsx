'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function AdminPhotos() {
  const { user } = useRequireAuth(); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const [reason, setReason] = useState<Record<string, string>>({});
  const load = useCallback(() => api<any[]>('/admin/photos').then(setRows).catch((e) => setErr(e instanceof ApiError && e.status === 403 ? 'Verifier access required' : e.message)), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  const decide = async (id: string, decision: 'approve' | 'reject') => {
    setErr(''); try { await api(`/admin/photos/${id}/decision`, { method: 'POST', body: JSON.stringify({ decision, note: reason[id] }) }); load(); } catch (e: any) { setErr(e.message); }
  };
  if (!user || !rows) return err ? <p role="alert" className="card p-5 text-danger">{err}</p> : <div className="skeleton h-40" />;
  return (
    <div className="space-y-3">
      <div><h1 className="text-lg font-bold">Product photos to review</h1><p className="text-sm text-muted">Approve a photo only if it shows the actual pack of this medicine, is clear, and has no personal details, prices or other text that does not belong. Approved photos appear for every customer.</p></div>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {rows.length === 0 ? <p className="card p-4 text-sm text-muted">No photos waiting for review.</p> : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{rows.map((r) => (
          <li key={r.id} className="card flex flex-col gap-2 p-3 text-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/admin/photos/${r.id}/image`} alt={`Photo of ${r.name}`} className="h-48 w-full rounded bg-white object-contain" />
            <div><b>{r.name}</b>{r.strength && r.strength !== '-' ? ` · ${r.strength}` : ''}<div className="text-xs text-muted">{r.packSize} · from {r.pharmacyName} · {dateTime(r.createdAt)} · {Math.round(r.bytes / 1024)} KB</div></div>
            <label htmlFor={`n-${r.id}`} className="sr-only">Reason, if rejecting</label>
            <input id={`n-${r.id}`} className="input" placeholder="Reason, if rejecting" maxLength={200} value={reason[r.id] ?? ''} onChange={(e) => setReason({ ...reason, [r.id]: e.target.value })} />
            <div className="flex gap-2"><button className="btn-primary flex-1" onClick={() => decide(r.id, 'approve')}>Approve</button><button className="btn-outline flex-1" disabled={!reason[r.id]?.trim()} onClick={() => decide(r.id, 'reject')}>Reject</button></div>
          </li>))}</ul>)}
    </div>
  );
}
