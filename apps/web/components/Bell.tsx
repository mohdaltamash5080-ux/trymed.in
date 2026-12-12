'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Bell as BellIcon } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export function Bell() {
  const { user } = useAuth(); const [n, setN] = useState(0);
  useEffect(() => { if (!user) { setN(0); return; } const l = () => api('/notifications/unread').then((r) => setN(r.unread)).catch(() => {}); l(); const t = setInterval(l, 30000); return () => clearInterval(t); }, [user]);
  if (!user) return null;
  return <Link href="/notifications" className="btn-ghost relative !px-2" aria-label={`Notifications${n ? `, ${n} unread` : ''}`}><BellIcon size={18} />{n > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-accent-text px-1 text-center text-[10px] font-bold leading-4 text-white">{n > 9 ? '9+' : n}</span>}</Link>;
}
