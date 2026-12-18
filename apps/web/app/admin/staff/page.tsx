'use client';
import { PasswordInput } from '@/components/PasswordInput';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { ROLE_LABEL, type AdminRole } from '@/lib/adminNav';
import { useRequireAuth } from '@/lib/useRequireAuth';

const ROLES = Object.keys(ROLE_LABEL) as AdminRole[];
const DESC: Record<AdminRole, string> = { super_admin: 'Everything, including staff and settings', verifier: 'Pharmacy, delivery partner and catalogue verification', finance: 'Refunds, settlements, order and settings view', support: 'Support tickets and order view' };

export default function AdminStaff() {
  const { user } = useRequireAuth(); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [f, setF] = useState({ fullName: '', email: '', password: '', adminRole: 'support' as AdminRole });
  const load = useCallback(() => api<any[]>('/admin/staff').then(setRows).catch((e) => setErr(e instanceof ApiError && e.status === 403 ? 'Only a super admin can manage staff.' : e.message)), []);
  useEffect(() => { if (user) load(); }, [user, load]);
  const act = async (fn: () => Promise<any>, ok: string) => { setErr(''); setMsg(''); try { await fn(); setMsg(ok); load(); } catch (e: any) { setErr(e.message); } };
  const create = (e: React.FormEvent) => { e.preventDefault(); act(async () => { await api('/admin/staff', { method: 'POST', body: JSON.stringify(f) }); setF({ ...f, fullName: '', email: '', password: '' }); }, 'Admin created. They must set up an authenticator at first sign-in.'); };
  if (!user || !rows) return err ? <p role="alert" className="card p-5 text-danger">{err}</p> : <div className="skeleton h-40" />;
  return (
    <div className="grid gap-5 md:grid-cols-[1fr_340px]">
      <section><h1 className="mb-2 text-lg font-bold">Admin staff</h1>{err && <p role="alert" className="mb-2 text-sm text-danger">{err}</p>}{msg && <p role="status" className="mb-2 text-sm text-brand">{msg}</p>}
        <ul className="space-y-2">{rows.map((r) => { const me = r.id === user.id; return (
          <li key={r.id} className="card space-y-2 p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><span><b>{r.fullName}</b>{me && ' (you)'}{r.isDemo && ' · demo'}<br /><span className="text-muted">{r.email} · MFA {r.mfaEnabled ? 'on' : 'not set up'}</span></span>
            <label className="text-xs">Role <select className="input !inline-block !h-9 !w-auto" disabled={me} value={r.adminRole} onChange={(e) => act(() => api(`/admin/staff/${r.id}/role`, { method: 'PUT', body: JSON.stringify({ adminRole: e.target.value }) }), 'Role changed. They are signed out of existing sessions.')}>{ROLES.map((x) => <option key={x} value={x}>{ROLE_LABEL[x]}</option>)}</select></label></div>
            {!me && <div className="flex gap-3 text-xs"><button className="font-semibold text-brand hover:underline" onClick={() => confirm('Reset this admin\'s authenticator? They must set it up again at next sign-in.') && act(() => api(`/admin/staff/${r.id}/reset-mfa`, { method: 'POST', body: '{}' }), 'Authenticator reset.')}>Reset authenticator</button><button className="font-semibold text-danger hover:underline" onClick={() => confirm('Deactivate this admin?') && act(() => api(`/admin/staff/${r.id}/deactivate`, { method: 'POST', body: '{}' }), 'Admin deactivated.')}>Deactivate</button></div>}</li>); })}</ul></section>
      <form onSubmit={create} className="card h-fit space-y-3 p-4"><h2 className="font-bold">Add an admin</h2>
        <label className="block text-sm">Full name<input className="input mt-1" required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></label>
        <label className="block text-sm">Email<input type="email" className="input mt-1" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label className="block text-sm">Initial password (12+ characters)<PasswordInput minLength={12} required autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        <label className="block text-sm">Role<select className="input mt-1" value={f.adminRole} onChange={(e) => setF({ ...f, adminRole: e.target.value as AdminRole })}>{ROLES.map((x) => <option key={x} value={x}>{ROLE_LABEL[x]}</option>)}</select></label>
        <p className="text-xs text-muted">{DESC[f.adminRole]}. Share the password through a secure channel; the person should change it with "forgot password".</p>
        <button className="btn-primary">Create admin</button></form>
    </div>
  );
}
