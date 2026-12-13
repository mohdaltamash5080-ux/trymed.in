'use client';
import { useEffect, useState } from 'react';
import { Banknote } from 'lucide-react';
import { api } from '@/lib/api';
import { rupees } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function DeliveryCash() {
  const { user } = useRequireAuth(); const [cash, setCash] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { if (user) api('/delivery/cash').then(setCash).catch((e) => setErr(e.message)); }, [user]);
  if (!user) return <div className="skeleton h-40" />;
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="flex items-center gap-2 text-xl font-bold"><Banknote size={20} className="text-brand" /> Cash to hand over</h1>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {!cash && !err && <div className="skeleton h-24" />}
      {cash && (cash.collectedPaise > 0
        ? <section className="card space-y-2 p-4 text-sm" aria-label="Cash to hand over">
            <p>Collected on cash orders: <b>{rupees(cash.collectedPaise)}</b></p>
            <p>Handed over: <b>{rupees(cash.depositedPaise)}</b></p>
            <p className="text-base">Still to hand over: <b>{rupees(cash.outstandingPaise)}</b></p>
            <p className="text-xs text-muted">Hand cash over as instructed by TRYMED. Finance records each hand-over here.</p>
          </section>
        : <p className="card p-4 text-sm text-muted">You have not collected any cash yet. Cash from cash-on-delivery orders will show up here.</p>)}
    </div>
  );
}
