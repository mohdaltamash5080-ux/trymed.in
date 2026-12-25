'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { useTheme } from '@/lib/theme';
import { ThemeChoice } from '@/components/ThemeChoice';

export default function Settings() {
  const { user } = useRequireAuth();
  const { mode, setMode } = useTheme(); const { refresh } = useAuth();
  const [name, setName] = useState(''); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (user) setName(user.fullName === 'TRYMED customer' ? '' : user.fullName); }, [user]);
  const saveName = async (e: React.FormEvent) => { e.preventDefault(); setMsg(null);
    try { await api('/auth/profile', { method: 'PATCH', body: JSON.stringify({ fullName: name.trim() }) }); await refresh(); setMsg({ ok: true, text: 'Name saved.' }); } catch (x: any) { setMsg({ ok: false, text: x.message }); } };
  if (!user) return <div className="skeleton h-40" />;
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-xl font-bold">Settings</h1>
      <section className="card p-4" aria-labelledby="profile">
        <h2 id="profile" className="font-bold">Your name</h2>
        <p className="mt-1 text-sm text-muted">Shown on your orders and to the delivery partner.</p>
        <form onSubmit={saveName} className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-[14rem] flex-1"><label htmlFor="pname" className="text-sm font-medium">Full name</label><input id="pname" className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} autoComplete="name" /></div>
          <button className="btn-primary" disabled={name.trim().length < 2}>Save</button>
        </form>
        {msg && <p role="status" className={`mt-2 text-sm ${msg.ok ? 'text-brand' : 'text-danger'}`}>{msg.text}</p>}
      </section>
      <section className="card p-4" aria-labelledby="appearance">
        <h2 id="appearance" className="font-bold">Appearance</h2>
        <p className="mt-1 text-sm text-muted">Choose how TryMed looks. It is saved to your account, so it is the same on every phone or computer you sign in on.</p>
        <div className="mt-3"><ThemeChoice value={mode} onChange={setMode} /></div>
        <p role="status" className="mt-2 text-xs text-muted">Saved: {mode === 'system' ? 'Default (follows your device)' : mode === 'light' ? 'Light' : 'Dark'}.</p>
      </section>
      <p className="text-sm"><Link href="/account" className="font-semibold text-brand underline">Back to my account</Link></p>
    </div>
  );
}
