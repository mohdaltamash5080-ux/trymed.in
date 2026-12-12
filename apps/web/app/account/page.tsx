'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { useLocation } from '@/lib/location';

interface Addr { id: string; label: string; line1: string; pincode: string; isDefault: boolean }

export default function Account() {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const { loc } = useLocation();
  const [addrs, setAddrs] = useState<Addr[]>([]);
  const [form, setForm] = useState({ label: 'home', line1: '', pincode: '' });
  const [error, setError] = useState('');

  useEffect(() => { if (!loading && !user) router.replace('/login'); }, [loading, user, router]);
  const load = () => api<Addr[]>('/addresses').then(setAddrs).catch(() => {});
  useEffect(() => { if (user) load(); }, [user]);

  if (!user) return <div className="skeleton h-40" />;
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    try { await api('/addresses', { method: 'POST', body: JSON.stringify({ ...form, ...(loc ? { lat: loc.lat, lng: loc.lng } : {}) }) }); setForm({ label: 'home', line1: '', pincode: '' }); load(); } catch (err: any) { setError(err.message); }
  };
  const del = async () => {
    if (!confirm('Delete your account and saved addresses? This cannot be undone.')) return;
    await api('/auth/account', { method: 'DELETE' }); await logout(); router.push('/');
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <section className="card p-4"><h1 className="text-lg font-bold">{user.fullName}</h1><p className="text-sm text-muted">{user.email ?? user.mobile}</p>
        {user.fullName === 'TRYMED customer' && <p className="mt-2 rounded border border-accent/40 bg-accent/10 p-2 text-sm">Add your name so we know who to deliver to. <Link href="/settings" className="font-semibold text-brand underline">Add your name</Link></p>}
        <div className="mt-3 flex flex-wrap gap-2">{user.role !== 'customer' && user.role !== 'admin' && <Link href="/mfa" className="btn-outline">Two-step sign-in{user.mfa === 'ok' ? ': on' : ''}</Link>}<Link href="/settings" className="btn-outline">Settings</Link><Link href="/orders" className="btn-outline">My orders</Link><Link href="/prescriptions" className="btn-outline">My prescriptions</Link><button className="btn-outline" onClick={async () => { await logout(); router.push('/'); }}>Logout</button><button className="btn-ghost text-danger" onClick={del}><Trash2 size={16} /> Delete account</button></div></section>
      <section className="card p-4">
        <h2 className="font-bold">Saved addresses</h2>
        {addrs.length === 0 ? <p className="mt-2 text-sm text-muted">No saved addresses yet.</p> : <ul className="mt-2 divide-y divide-line">{addrs.map((a) => (
          <li key={a.id} className="flex items-center justify-between py-2 text-sm"><span><b className="capitalize">{a.label}</b>{a.isDefault && <span className="ml-2 rounded bg-brand-mint px-1.5 text-xs text-brand">Default</span>}<br />{a.line1}, {a.pincode}</span>
            <button className="text-danger hover:underline" onClick={async () => { await api(`/addresses/${a.id}`, { method: 'DELETE' }); load(); }}>Remove</button></li>))}</ul>}
        <form onSubmit={add} className="mt-4 grid gap-2 sm:grid-cols-[110px_1fr_110px_auto]">
          <label className="sr-only" htmlFor="al">Label</label><select id="al" className="input" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })}><option value="home">Home</option><option value="work">Work</option><option value="other">Other</option></select>
          <label className="sr-only" htmlFor="a1">Address</label><input id="a1" className="input" placeholder="House, street, area" value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} required />
          <label className="sr-only" htmlFor="ap">PIN</label><input id="ap" className="input" placeholder="PIN code" inputMode="numeric" maxLength={6} value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '') })} required />
          <button className="btn-primary">Add</button>
        </form>
        <p className="mt-2 text-xs text-muted">{loc ? `New addresses are pinned to your selected delivery location (${loc.label}).` : 'Select a delivery location first so the address can be pinned for delivery.'}</p>
        {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      </section>
    </div>
  );
}
