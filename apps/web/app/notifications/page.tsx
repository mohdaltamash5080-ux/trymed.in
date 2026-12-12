'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useRequireAuth } from '@/lib/useRequireAuth';

export default function Notifications() {
  const { user } = useRequireAuth(); const [d, setD] = useState<any>(null);
  const load = useCallback(() => api('/notifications').then(setD).catch(() => setD({ items: [], unread: 0 })), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  const readAll = async () => { await api('/notifications/read', { method: 'POST', body: '{}' }); load(); };
  const open = (id: string) => api('/notifications/read', { method: 'POST', body: JSON.stringify({ ids: [id] }) }).catch(() => {});
  if (!user || !d) return <div className="skeleton h-40" />;
  return (
    <div className="mx-auto max-w-xl space-y-3"><div className="flex items-center justify-between"><h1 className="text-lg font-bold">Notifications</h1>{d.unread > 0 && <button className="text-sm font-semibold text-brand hover:underline" onClick={readAll}>Mark all as read</button>}</div>
      {d.items.length === 0 ? <p className="card p-4 text-sm text-muted">Nothing yet. Updates about your orders and prescriptions will appear here.</p> : (
        <ul className="space-y-2">{d.items.map((n: any) => { const inner = <><p className={`text-sm ${n.read ? '' : 'font-bold'}`}>{!n.read && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-accent" aria-label="Unread" />}{n.title}</p><p className="text-sm text-muted">{n.body}</p><p className="mt-1 text-xs text-muted">{dateTime(n.createdAt)}</p></>;
          return <li key={n.id}>{n.link && n.link.startsWith('/') ? <Link href={n.link} onClick={() => open(n.id)} className="card block p-3 hover:border-brand">{inner}</Link> : <div className="card p-3">{inner}</div>}</li>; })}</ul>)}
    </div>
  );
}
