'use client';
import { LoadError } from '@/components/LoadError';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { Thread } from '@/components/Thread';

export default function Ticket() {
  const { user } = useRequireAuth(); const { id } = useParams<{ id: string }>(); const [t, setT] = useState<any>(null); const [err, setErr] = useState('');
  const load = useCallback(() => api(`/support/tickets/${id}`).then(setT).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { if (user) { load(); const i = setInterval(load, 15000); return () => clearInterval(i); } }, [user, load]);
  if (!user || !t) return err ? <LoadError message={err} what="support request" backHref="/support" backLabel="Support" /> : <div className="skeleton h-40" />;
  return <div className="mx-auto max-w-xl space-y-3"><div><h1 className="text-lg font-bold">{t.subject}</h1><p className="text-sm text-muted">{t.ticketNumber} · {t.status.replace('_', ' ')} · {dateTime(t.createdAt)}{t.orderNumber && <> · order <a className="font-semibold text-brand" href={`/orders/${t.orderId}`}>{t.orderNumber}</a></>}</p></div>
    <Thread messages={t.messages} closed={t.status === 'closed'} onSend={async (body) => { await api(`/support/tickets/${id}/reply`, { method: 'POST', body: JSON.stringify({ body }) }); await load(); }} youLabel="You" otherLabel="TRYMED support" /></div>;
}
