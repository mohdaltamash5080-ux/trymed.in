'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function AdminMfa() {
  const { user, loading, refresh } = useAuth(); const router = useRouter();
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string } | null>(null); const [qr, setQr] = useState('');
  const [code, setCode] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [recovery, setRecovery] = useState<string[] | null>(null);

  useEffect(() => { if (!loading && !user) router.replace('/login'); else if (!loading && user && user.role !== 'admin') router.replace('/'); else if (user?.mfa === 'ok' && !recovery) router.replace('/admin'); }, [loading, user, recovery, router]);
  useEffect(() => { if (user?.mfa === 'enroll' && !setup) api('/auth/mfa/setup', { method: 'POST', body: '{}' }).then(setSetup).catch((e) => setErr(e.message)); }, [user, setup]);
  useEffect(() => { if (setup) QRCode.toDataURL(setup.otpauthUri, { margin: 1, width: 180 }).then(setQr); }, [setup]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await api(user!.mfa === 'enroll' ? '/auth/mfa/enable' : '/auth/mfa/verify', { method: 'POST', body: JSON.stringify({ code: code.trim() }) });
      if (r.recoveryCodes) setRecovery(r.recoveryCodes); await refresh(); if (!r.recoveryCodes) router.replace('/admin');
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); setCode(''); }
  };

  if (loading || !user) return <div className="skeleton h-40" />;
  if (recovery) return (
    <div className="card mx-auto max-w-md space-y-3 p-5"><h1 className="flex items-center gap-2 text-lg font-bold"><ShieldCheck className="text-brand" /> Multi-factor authentication is on</h1>
      <p className="text-sm">Save these recovery codes somewhere safe. Each works once if you lose your authenticator. <b>They are shown only now.</b></p>
      <ul className="grid grid-cols-2 gap-1 rounded bg-brand-mint p-3 font-mono text-sm">{recovery.map((c) => <li key={c}>{c}</li>)}</ul>
      <button className="btn-primary" onClick={() => router.replace('/admin')}>I have saved them. Continue</button></div>
  );
  const enroll = user.mfa === 'enroll';
  return (
    <form onSubmit={submit} className="card mx-auto max-w-md space-y-3 p-5">
      <h1 className="flex items-center gap-2 text-lg font-bold"><ShieldCheck className="text-brand" /> {enroll ? 'Set up multi-factor authentication' : 'Enter your authentication code'}</h1>
      {enroll ? (
        <>
          <p className="text-sm">Administrator accounts must use an authenticator app (Google Authenticator, Authy, 1Password and similar). Scan the code, then enter the 6-digit code it shows.</p>
          {qr ? <img src={qr} alt="QR code for your authenticator app" width={180} height={180} className="mx-auto" /> : <div className="skeleton mx-auto h-44 w-44" />}
          {setup && <p className="break-all text-center text-xs text-muted">Or enter this key manually: <span className="font-mono text-charcoal">{setup.secret}</span></p>}
        </>
      ) : <p className="text-sm">Open your authenticator app and enter the current 6-digit code, or one of your recovery codes.</p>}
      <label className="block text-sm font-semibold" htmlFor="mfa-code">{enroll ? '6-digit code' : 'Code'}</label>
      <input id="mfa-code" className="input text-center text-lg tracking-widest" autoComplete="one-time-code" inputMode={enroll ? 'numeric' : 'text'} maxLength={12} required value={code} onChange={(e) => setCode(e.target.value)} />
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <button className="btn-primary w-full" disabled={busy || code.trim().length < 6 || (enroll && !setup)}>{enroll ? 'Turn on and continue' : 'Verify'}</button>
    </form>
  );
}
