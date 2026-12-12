'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Optional two-step sign-in (authenticator app) for pharmacy and delivery accounts. Administrators use /admin/mfa. */
export default function Mfa() {
  const { user, loading, refresh } = useAuth(); const router = useRouter();
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string } | null>(null); const [qr, setQr] = useState('');
  const [code, setCode] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [recovery, setRecovery] = useState<string[] | null>(null);
  useEffect(() => { if (!loading && !user) router.replace('/login'); else if (user?.role === 'admin') router.replace('/admin/mfa'); else if (user?.role === 'customer') router.replace('/account'); }, [loading, user, router]);
  useEffect(() => { if (setup) QRCode.toDataURL(setup.otpauthUri, { margin: 1, width: 180 }).then(setQr); }, [setup]);
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(''); try { await f(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); setCode(''); } };
  const post = (path: string, body: object = {}) => api(path, { method: 'POST', body: JSON.stringify(body) });
  if (loading || !user || user.role === 'admin' || user.role === 'customer') return <div className="skeleton h-40" />;

  if (recovery) return (
    <div className="card mx-auto max-w-md space-y-3 p-5"><h1 className="flex items-center gap-2 text-lg font-bold"><ShieldCheck className="text-brand" /> Two-step sign-in is on</h1>
      <p className="text-sm">Save these recovery codes somewhere safe. Each works once if you lose your authenticator. <b>They are shown only now.</b></p>
      <ul className="grid grid-cols-2 gap-1 rounded bg-brand-mint p-3 font-mono text-sm">{recovery.map((c) => <li key={c}>{c}</li>)}</ul>
      <button className="btn-primary" onClick={() => router.replace('/account')}>I have saved them. Continue</button></div>
  );
  const codeField = (label: string, hint: string) => (<><label className="block text-sm font-semibold" htmlFor="mfa-code">{label}</label><input id="mfa-code" className="input text-center text-lg tracking-widest" autoComplete="one-time-code" maxLength={12} required value={code} onChange={(e) => setCode(e.target.value)} aria-describedby="mfa-hint" /><p id="mfa-hint" className="text-xs text-muted">{hint}</p></>);
  const errEl = err && <p role="alert" className="text-sm text-danger">{err}</p>;

  if (user.mfa === 'verify') return (
    <form className="card mx-auto max-w-md space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); run(async () => { await post('/auth/mfa/verify', { code: code.trim() }); await refresh(); router.replace(user.role === 'delivery_partner' ? '/delivery' : '/partner/dashboard'); }); }}>
      <h1 className="flex items-center gap-2 text-lg font-bold"><ShieldCheck className="text-brand" /> Enter your authentication code</h1>
      {codeField('Code', 'Open your authenticator app, or use one of your recovery codes.')}{errEl}
      <button className="btn-primary w-full" disabled={busy || code.trim().length < 6}>Verify</button></form>
  );
  if (user.mfa === 'ok') return (
    <form className="card mx-auto max-w-md space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); if (!confirm('Turn off two-step sign-in?')) return; run(async () => { await post('/auth/mfa/disable', { code: code.trim() }); await refresh(); }); }}>
      <h1 className="flex items-center gap-2 text-lg font-bold"><ShieldCheck className="text-brand" /> Two-step sign-in is on</h1>
      <p className="text-sm">Your account asks for an authenticator code each time you sign in. To turn it off, enter a current code or a recovery code.</p>
      {codeField('Code', 'Needed to turn it off.')}{errEl}
      <button className="btn-outline w-full" disabled={busy || code.trim().length < 6}>Turn off</button></form>
  );
  // off: opt in
  return (
    <div className="card mx-auto max-w-md space-y-3 p-5"><h1 className="flex items-center gap-2 text-lg font-bold"><ShieldCheck className="text-brand" /> Two-step sign-in</h1>
      {!setup ? (<>
        <p className="text-sm">Protect this account with an authenticator app (Google Authenticator, Authy, 1Password and similar). It is optional but recommended, because this account can see {user.role === 'delivery_partner' ? 'customer addresses and cash balances' : 'prescriptions, orders and bank details'}.</p>
        {errEl}<button className="btn-primary w-full" disabled={busy} onClick={() => run(async () => setSetup(await post('/auth/mfa/setup')))}>Set up</button></>) : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await post('/auth/mfa/enable', { code: code.trim() }); setRecovery(r.recoveryCodes); await refresh(); }); }}>
          <p className="text-sm">Scan the code, then enter the 6-digit code the app shows.</p>
          {qr ? <img src={qr} alt="QR code for your authenticator app" width={180} height={180} className="mx-auto" /> : <div className="skeleton mx-auto h-44 w-44" />}
          <p className="break-all text-center text-xs text-muted">Or enter this key manually: <span className="font-mono text-charcoal">{setup.secret}</span></p>
          {codeField('6-digit code', 'From your authenticator app.')}{errEl}
          <button className="btn-primary w-full" disabled={busy || code.trim().length < 6}>Turn on</button></form>)}
    </div>
  );
}
