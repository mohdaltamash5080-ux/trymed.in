'use client';
import { DeliveryMix } from '@/components/DeliveryMix';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { dateTime, rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function PartnerSettlements() {
  const { user } = useRequireAuth(); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('');
  useEffect(() => { if (user) api('/partner/settlements').then(setRows).catch((e) => setErr(e instanceof ApiError && e.status === 403 ? 'Only a pharmacy owner can view settlements.' : e.message)); }, [user]);
  if (!user || !rows) return err ? <p role="alert" className="card p-5 text-danger">{err}</p> : <div className="skeleton h-40" />;
  return (
    <div className="space-y-3"><h1 className="text-lg font-bold">Settlements</h1>
      {rows.length === 0 ? <p className="card p-4 text-sm text-muted">No settlements yet. They appear after the platform settles your delivered orders.</p> : <ul className="space-y-2">{rows.map((s) => <li key={s.id} className="card p-3 text-sm"><b>Up to {s.periodEnd.slice(0, 10)}</b> · {s.orderCount} orders <DeliveryMix total={s.orderCount} store={s.storeOrderCount ?? 0} /> · <b>{s.status === 'paid' ? 'Paid' : 'Pending payment'}</b><br /><span className="text-muted">Items {rupees(Number(s.grossPaise))} − commission {rupees(Number(s.commissionPaise))} ({s.commissionBps / 100}%) {Number(s.storeDeliveryFeePaise) > 0 && <> + delivery fees kept by the store {rupees(Number(s.storeDeliveryFeePaise))}</>}{Number(s.storeCashHeldPaise) > 0 && <> − cash the store already collected {rupees(Number(s.storeCashHeldPaise))}</>} = <b className="text-charcoal">{rupees(Number(s.netPaise))}</b>{Number(s.netPaise) < 0 && ' (you owe TryMed)'}{s.paymentReference && ` · ref ${s.paymentReference}`} · {dateTime(s.createdAt)}</span></li>)}</ul>}</div>
  );
}
