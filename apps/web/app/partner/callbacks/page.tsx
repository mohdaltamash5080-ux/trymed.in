'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Phone, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function PartnerCallbacks() {
  const { user } = useRequireAuth();
  const [rows, setRows] = useState<any[] | null>(null); const [denied, setDenied] = useState(false); const [error, setError] = useState('');
  const load = useCallback(() => api<any[]>('/partner/callbacks').then(setRows).catch((e) => { if (e instanceof ApiError && e.status === 403) setDenied(true); else setError(e.message); }), []);
  useEffect(() => { if (user) { load(); const t = setInterval(load, 20000); return () => clearInterval(t); } }, [user, load]);
  const update = async (id: string, status: string) => {
    const note = prompt(status === 'closed' ? 'Closing note (optional):' : 'What did you advise? (optional)') ?? undefined;
    try { await api(`/partner/callbacks/${id}`, { method: 'PUT', body: JSON.stringify({ status, note: note || undefined }) }); load(); } catch (e: any) { setError(e.message); }
  };
  if (!user) return <div className="skeleton h-40" />;
  if (denied) return <div className="card mx-auto max-w-md p-6 text-center"><ShieldAlert className="mx-auto text-danger" /><p className="mt-2 font-semibold">Registered pharmacist access required</p><Link href="/partner/dashboard" className="btn-outline mt-3">Back</Link></div>;
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-lg font-bold">Callback requests</h1><Link href="/partner/dashboard" className="text-sm text-brand hover:underline">← Dashboard</Link>
      <p className="mt-2 rounded bg-brand-mint p-2 text-xs text-brand">Guide customers only within your professional scope. Do not diagnose or prescribe. Prescription-only medicines need a verified prescription. Send customers with possible emergencies to call 112.</p>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      <ul className="mt-3 space-y-3">{rows === null ? <div className="skeleton h-20" /> : rows.length === 0 ? <li className="card p-8 text-center text-sm text-muted">No callback requests.</li> : rows.map((r) => (
        <li key={r.id} className="card p-4 text-sm"><div className="flex items-center justify-between"><b>{r.firstName}</b><span className="font-semibold capitalize text-brand">{r.status}</span></div>
          <p className="mt-1">{r.concern}</p><p className="mt-1 flex items-center gap-1.5 text-muted"><Phone size={14} />{r.phone} · {dateTime(r.createdAt)}</p>{r.note && <p className="mt-1">Note: {r.note}</p>}
          {r.status !== 'closed' && <div className="mt-2 flex gap-2">{r.status === 'requested' && <button className="btn-primary !h-9" onClick={() => update(r.id, 'contacted')}>Mark contacted</button>}<button className="btn-outline !h-9" onClick={() => update(r.id, 'closed')}>Close</button></div>}</li>))}</ul>
    </div>
  );
}
