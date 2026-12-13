'use client';
import { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import { api } from '@/lib/api';
import { rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function DeliveryEarnings() {
  const { user } = useRequireAuth(); const [earn, setEarn] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { if (user) api('/delivery/earnings').then(setEarn).catch((e) => setErr(e.message)); }, [user]);
  if (!user) return <div className="skeleton h-40" />;
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="flex items-center gap-2 text-xl font-bold"><Wallet size={20} className="text-brand" /> Earnings</h1>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {!earn && !err && <div className="skeleton h-24" />}
      {earn && <section className="card space-y-3 p-4" aria-label="Earnings">
        <div className="grid grid-cols-2 gap-3">
          <div><p className="text-sm text-muted">Today</p><p className="text-2xl font-bold">{rupees(earn.today.paise)}</p><p className="text-xs text-muted">{earn.today.trips} deliveries</p></div>
          <div><p className="text-sm text-muted">Last 7 days</p><p className="text-2xl font-bold">{rupees(earn.week.paise)}</p><p className="text-xs text-muted">{earn.week.trips} deliveries</p></div>
        </div>
        <p className="text-xs text-muted">Your earning for a delivery depends on the value of the order: bigger orders pay more. Payouts are not automated yet.</p>
      </section>}
    </div>
  );
}
