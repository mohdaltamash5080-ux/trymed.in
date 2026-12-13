'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Briefcase, Check, ClipboardList, FileText, Headphones, Home, LayoutDashboard, LogOut, MapPin, Pencil, Settings as Cog, ShieldCheck, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLocation } from '@/lib/location';
import { useRequireAuth } from '@/lib/useRequireAuth';
import { MAPS_KEY } from '@/lib/maps';
import { MapPicker } from '@/components/MapPicker';
import { PushToggle } from '@/components/PushToggle';

interface Addr { id: string; label: 'home' | 'work' | 'other'; line1: string; line2: string | null; locality: string | null; city: string | null; pincode: string; isDefault: boolean; lat: number | null; lng: number | null }
const PLACEHOLDER_NAME = 'TRYMED customer';
const ICON = { home: Home, work: Briefcase, other: MapPin } as const;
const initials = (n: string) => (n === PLACEHOLDER_NAME ? '' : n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join(''));
const maskMobile = (m: string) => (m.length > 4 ? `${m.slice(0, m.startsWith('+') ? 3 : 0)}••••••${m.slice(-4)}` : m);

export default function Account() {
  const { user } = useRequireAuth(); const { logout, refresh } = useAuth(); const router = useRouter(); const { loc } = useLocation();
  const [addrs, setAddrs] = useState<Addr[] | null>(null); const [error, setError] = useState(''); const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState(false); const [name, setName] = useState('');
  const [form, setForm] = useState({ label: 'home' as Addr['label'], line1: '', line2: '', pincode: '' }); const [pin, setPin] = useState<{ lat: number; lng: number; locality?: string } | null>(null);
  const [mapOpen, setMapOpen] = useState(false); const [adding, setAdding] = useState(false); const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(() => api<Addr[]>('/addresses').then(setAddrs).catch(() => setAddrs([])), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  useEffect(() => { if (user) setName(user.fullName === PLACEHOLDER_NAME ? '' : user.fullName); }, [user]);
  if (!user) return <div className="skeleton h-40" />;

  const needsName = user.fullName === PLACEHOLDER_NAME;
  const saveName = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setMsg('');
    try { await api('/auth/profile', { method: 'PATCH', body: JSON.stringify({ fullName: name.trim() }) }); await refresh(); setEditing(false); setMsg('Name saved.'); } catch (x: any) { setError(x.message); }
  };
  const act = async (fn: () => Promise<any>, ok?: string) => { setError(''); setMsg(''); try { await fn(); if (ok) setMsg(ok); await load(); } catch (x: any) { setError(x.message); } };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const at = pin ?? (loc ? { lat: loc.lat, lng: loc.lng } : null);
    act(async () => { await api('/addresses', { method: 'POST', body: JSON.stringify({ label: form.label, line1: form.line1.trim(), ...(form.line2.trim() ? { line2: form.line2.trim() } : {}), pincode: form.pincode, ...(pin?.locality ? { locality: pin.locality } : {}), ...(at ? { lat: at.lat, lng: at.lng } : {}) }) }); setForm({ label: 'home', line1: '', line2: '', pincode: '' }); setPin(null); setAdding(false); }, 'Address saved.');
  };
  const remove = (a: Addr) => { if (confirm(`Remove your ${a.label} address?`)) act(() => api(`/addresses/${a.id}`, { method: 'DELETE' })); };
  const del = async () => { await api('/auth/account', { method: 'DELETE' }); await logout(); router.push('/'); };

  const links = [
    { href: '/orders', label: 'My orders', icon: ClipboardList }, { href: '/prescriptions', label: 'My prescriptions', icon: FileText },
    { href: '/support', label: 'Help and support', icon: Headphones }, { href: '/settings', label: 'Settings', icon: Cog },
  ];
  const dash = user.role === 'admin' ? { href: '/admin', label: 'Admin dashboard' } : ['pharmacy_owner', 'pharmacist', 'pharmacy_staff'].includes(user.role) ? { href: '/partner/dashboard', label: 'Pharmacy dashboard' } : user.role === 'delivery_partner' ? { href: '/delivery', label: 'Delivery app' } : null;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <section className="card p-5" aria-label="Your profile">
        <div className="flex items-start gap-4">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-brand text-xl font-bold text-white" aria-hidden>{initials(user.fullName) || '?'}</span>
          <div className="min-w-0 flex-1">
            {editing || needsName ? (
              <form onSubmit={saveName} className="flex flex-wrap items-end gap-2">
                <div className="min-w-[12rem] flex-1"><label htmlFor="pn" className="text-xs text-muted">{needsName ? 'Add your name so we know who to deliver to' : 'Full name'}</label>
                  <input id="pn" className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} autoComplete="name" autoFocus={editing} /></div>
                <button className="btn-primary" disabled={name.trim().length < 2}><Check size={16} /> Save</button>
                {editing && <button type="button" className="btn-ghost" onClick={() => { setEditing(false); setName(user.fullName); }}><X size={16} /> Cancel</button>}
              </form>
            ) : (
              <div className="flex items-center gap-2"><h1 className="truncate text-xl font-bold">{user.fullName}</h1><button className="btn-ghost h-8 w-8 !px-0" onClick={() => setEditing(true)} aria-label="Edit name"><Pencil size={15} /></button></div>
            )}
            <dl className="mt-2 space-y-0.5 text-sm text-muted">
              {user.email && <div className="flex gap-2"><dt className="w-14">Email</dt><dd className="truncate text-charcoal dark:text-inherit">{user.email}</dd></div>}
              {user.mobile && <div className="flex gap-2"><dt className="w-14">Mobile</dt><dd className="text-charcoal dark:text-inherit">{maskMobile(user.mobile)}</dd></div>}
            </dl>
          </div>
        </div>
        {dash && <Link href={dash.href} className="btn-primary mt-4 w-full sm:w-auto"><LayoutDashboard size={16} /> {dash.label}</Link>}
        {user.role !== 'customer' && user.role !== 'admin' && <Link href="/mfa" className="btn-outline mt-3 inline-flex w-full sm:ml-2 sm:w-auto"><ShieldCheck size={16} /> Two-step sign-in{user.mfa === 'ok' ? ': on' : ''}</Link>}
        {msg && <p role="status" className="mt-3 text-sm font-medium text-brand">{msg}</p>}
      </section>

      <PushToggle />
      <nav aria-label="Account shortcuts" className="grid grid-cols-2 gap-3">
        {links.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="card flex items-center gap-3 p-3.5 text-sm font-semibold">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-mint text-brand"><Icon size={18} /></span>{label}
          </Link>))}
      </nav>

      <section className="card p-5" aria-labelledby="addr-h">
        <div className="flex items-center justify-between gap-3">
          <div><h2 id="addr-h" className="font-bold">Saved addresses</h2><p className="text-xs text-muted">Used at checkout. A map pin is needed so a pharmacy and delivery partner can find you.</p></div>
          {!adding && <button className="btn-outline shrink-0" onClick={() => setAdding(true)}>Add address</button>}
        </div>
        {addrs === null ? <div className="skeleton mt-3 h-16" /> : addrs.length === 0 && !adding ? (
          <p className="mt-4 rounded border border-dashed border-line p-4 text-center text-sm text-muted">No saved addresses yet. Add one to check out faster.</p>
        ) : (
          <ul className="mt-3 space-y-2">{addrs.map((a) => { const Icon = ICON[a.label] ?? MapPin; return (
            <li key={a.id} className="flex items-start gap-3 rounded border border-line p-3 text-sm">
              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-mint text-brand"><Icon size={16} /></span>
              <div className="min-w-0 flex-1">
                <p><b className="capitalize">{a.label}</b>{a.isDefault && <span className="ml-2 rounded bg-brand-mint px-1.5 py-0.5 text-xs font-semibold text-brand">Default</span>}</p>
                <p className="text-muted">{[a.line1, a.line2, a.locality, a.city].filter(Boolean).join(', ')} {a.pincode}</p>
                <p className={`mt-0.5 text-xs ${a.lat == null ? 'text-danger' : 'text-muted'}`}>{a.lat == null ? 'No map pin. You cannot order to this address until you add it again with a pin.' : 'Pinned on the map'}</p>
                <div className="mt-1.5 flex gap-3 text-xs font-semibold">{!a.isDefault && <button className="text-brand hover:underline" onClick={() => act(() => api(`/addresses/${a.id}/default`, { method: 'POST' }))}>Make default</button>}<button className="text-danger hover:underline" onClick={() => remove(a)}>Remove</button></div>
              </div>
            </li>); })}</ul>)}

        {adding && (
          <form onSubmit={add} className="mt-4 space-y-3 rounded border border-line p-3">
            <div className="flex gap-2" role="radiogroup" aria-label="Address type">{(['home', 'work', 'other'] as const).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={form.label === l} onClick={() => setForm({ ...form, label: l })} className={`rounded border px-3 py-1.5 text-sm capitalize ${form.label === l ? 'border-brand bg-mint font-semibold text-brand-dark' : 'border-line'}`}>{l}</button>))}</div>
            {MAPS_KEY && <button type="button" className="btn-outline w-full" onClick={() => setMapOpen(true)}><MapPin size={16} /> {pin ? 'Change pin on map' : 'Pick on map'}</button>}
            <div><label htmlFor="a1" className="text-sm font-medium">House, street, area</label><input id="a1" className="input mt-1" value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} required minLength={3} maxLength={200} autoComplete="address-line1" /></div>
            <div><label htmlFor="a2" className="text-sm font-medium">Flat, floor or landmark <span className="font-normal text-muted">(optional)</span></label><input id="a2" className="input mt-1" value={form.line2} onChange={(e) => setForm({ ...form, line2: e.target.value })} maxLength={200} autoComplete="address-line2" /></div>
            <div className="max-w-[12rem]"><label htmlFor="ap" className="text-sm font-medium">PIN code</label><input id="ap" className="input mt-1" inputMode="numeric" maxLength={6} value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '') })} required autoComplete="postal-code" /></div>
            <p className="text-xs text-muted">{pin ? 'Pinned from the map.' : loc ? `Will be pinned to your selected location (${loc.label}). Use the map to be exact.` : 'Select a delivery location first, or pick on the map, so the address can be pinned.'}</p>
            <div className="flex gap-2"><button className="btn-primary" disabled={form.line1.trim().length < 3 || form.pincode.length !== 6 || (!pin && !loc)}>Save address</button><button type="button" className="btn-ghost" onClick={() => { setAdding(false); setPin(null); }}>Cancel</button></div>
          </form>)}
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      </section>
      <MapPicker open={mapOpen} initial={pin ?? loc} onClose={() => setMapOpen(false)} onConfirm={(p) => { setMapOpen(false); setPin({ lat: p.lat, lng: p.lng, locality: p.locality }); setForm((f) => ({ ...f, line1: f.line1 || p.line.split(',').slice(0, 2).join(',').trim(), pincode: f.pincode || p.pincode || '' })); }} />

      <section className="card p-5" aria-labelledby="acct-h">
        <h2 id="acct-h" className="font-bold">Account</h2>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className="btn-outline" onClick={async () => { await logout(); router.push('/'); }}><LogOut size={16} /> Log out</button>
          {user.role !== 'customer' ? <p className="text-sm text-muted">This is a {user.role === 'admin' ? 'TRYMED admin' : 'partner'} account, so it cannot be deleted here. An administrator can close it.</p> : !confirmDelete ? <button className="btn-ghost text-danger" onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> Delete account</button> : (
            <span className="flex flex-wrap items-center gap-2 rounded border border-danger/40 bg-danger/5 p-2 text-sm"><span>Delete your account and saved addresses? This cannot be undone.</span><button className="btn-primary !bg-danger !h-9" onClick={del}>Yes, delete</button><button className="btn-ghost !h-9" onClick={() => setConfirmDelete(false)}>Keep my account</button></span>)}
        </div>
      </section>
    </div>
  );
}
