'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FileUp, FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { dateTime, RX_STATUS } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function Prescriptions() {
  const { user } = useRequireAuth();
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => { if (user) api<any[]>('/prescriptions').then(setRows).catch(() => setRows([])); }, [user]);
  if (!user) return <div className="skeleton h-40" />;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-3 flex items-center justify-between"><h1 className="text-xl font-bold">Your prescriptions</h1><Link href="/prescriptions/new" className="btn-primary"><FileUp size={16} /> Upload</Link></div>
      {rows === null ? <div className="skeleton h-20" /> : rows.length === 0 ? (
        <div className="card flex flex-col items-center p-10 text-center"><FileText size={32} className="text-muted" /><p className="mt-2 font-semibold">No prescriptions yet</p><p className="mt-1 text-sm text-muted">Upload a prescription and a pharmacist will review it.</p></div>
      ) : <ul className="space-y-2">{rows.map((r) => (
        <li key={r.id}><Link href={`/prescriptions/${r.id}`} className="card flex items-center justify-between gap-3 p-3 hover:border-brand">
          <div><div className="text-sm font-semibold">For {r.patientName}</div><div className="text-xs text-muted">{r.pharmacyName} · {dateTime(r.createdAt)} · {r.documentCount} file(s)</div></div>
          <span className={`rounded px-2 py-0.5 text-xs font-bold ${r.status === 'approved' ? 'bg-brand-mint text-brand' : r.status === 'rejected' || r.status === 'expired' ? 'bg-danger/10 text-danger' : 'bg-accent/15 text-accent-text'}`}>{RX_STATUS[r.status]}</span></Link></li>))}</ul>}
    </div>
  );
}
