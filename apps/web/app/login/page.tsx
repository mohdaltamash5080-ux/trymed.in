'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { ThemeChoice } from '@/components/ThemeChoice';
import { roleHome, safeNext } from '@/lib/roleHome';

type Tab = 'otp' | 'email';
type Mode = 'login' | 'register' | 'forgot';

export default function Login() {
  const router = useRouter();
  const { refresh, user: current, logout } = useAuth(); const { mode: theme, setMode: setTheme } = useTheme();
  const [tab, setTab] = useState<Tab>('otp'); const [otpOk, setOtpOk] = useState(true);
  useEffect(() => { api<{ otpAvailable: boolean }>('/auth/config').then((c) => { if (!c.otpAvailable) { setOtpOk(false); setTab('email'); } }).catch(() => {}); }, []);
  const [mode, setMode] = useState<Mode>('login');
  const [mobile, setMobile] = useState(''); const [code, setCode] = useState(''); const [name, setName] = useState('');
  const [sent, setSent] = useState(false); const [demoCode, setDemoCode] = useState(''); const [needName, setNeedName] = useState(false);
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [error, setError] = useState(''); const [info, setInfo] = useState(''); const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => { setError(''); setInfo(''); setBusy(true); try { await fn(); } catch (e: any) { setError(e.message === 'Incorrect email or password' ? `${e.message}. If you signed up with your mobile number, use the Mobile OTP tab instead.` : e.message); } finally { setBusy(false); } };
  const done = async () => { await refresh(); const me = await api<{ role: string; mfa?: string }>('/auth/me').catch(() => null); const next = safeNext(new URLSearchParams(window.location.search).get('next')); router.push(me && me.role !== 'admin' && me.mfa === 'verify' ? '/mfa' : next ?? roleHome(me?.role)); };

  const sendOtp = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const r = await api('/auth/otp/request', { method: 'POST', body: JSON.stringify({ mobile }) });
    setSent(true); if (r.demoMode) setDemoCode(r.demoCode);
  }); };
  const verifyOtp = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const r = await api('/auth/otp/verify', { method: 'POST', body: JSON.stringify({ mobile, code, fullName: needName ? name.trim() : undefined, themePreference: theme }) });
    if (r?.newUser) { setNeedName(true); return; }   // right code, new number: ask for a name, then send the same code again
    await done();
  }); };
  const submitEmail = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    if (mode === 'forgot') { const r = await api('/auth/password/forgot', { method: 'POST', body: JSON.stringify({ email }) }); setInfo(r.message); return; }
    if (mode === 'register') await api('/auth/register', { method: 'POST', body: JSON.stringify({ fullName: name, email, password, themePreference: theme }) });
    else await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    await done();
  }); };

  return (
    <div className="mx-auto max-w-sm">
      <div className="card p-5">
        {current && <div className="mb-4 rounded border border-accent/40 bg-accent/10 p-3 text-sm" data-testid="signed-in-as"><p>You are already signed in as <b>{current.fullName}</b>. Logging in below replaces that sign-in.</p><button type="button" className="mt-1 font-semibold text-brand underline" onClick={() => logout()}>Log out first</button></div>}
        <h1 className="text-lg font-bold">{mode === 'register' ? 'Create your account' : mode === 'forgot' ? 'Reset password' : 'Login or sign up'}</h1>
        <div className="mt-4 grid grid-cols-2 rounded border border-line text-sm font-semibold" role="tablist">
          {((otpOk ? ['otp', 'email'] : ['email']) as Tab[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setError(''); setMode('login'); }} className={`h-9 ${tab === t ? 'bg-brand text-white' : 'text-charcoal'}`}>{t === 'otp' ? 'Mobile OTP' : 'Email'}</button>)}
        </div>

        {tab === 'otp' ? (
          !sent ? (
            <form onSubmit={sendOtp} className="mt-4 space-y-3">
              <div><label htmlFor="mobile" className="text-sm font-medium">Mobile number</label>
                <div className="mt-1 flex"><span className="flex h-10 items-center rounded-l border border-r-0 border-line bg-black/[0.03] px-3 text-sm">+91</span>
                  <input id="mobile" className="input rounded-l-none" inputMode="numeric" maxLength={10} value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))} placeholder="10-digit number" /></div></div>
              <button className="btn-primary w-full" disabled={busy || mobile.length !== 10}>Send OTP</button>
            </form>
          ) : (
            <form onSubmit={verifyOtp} className="mt-4 space-y-3">
              {demoCode && <p className="rounded border border-accent/40 bg-accent/10 p-2 text-xs"><b>Demo mode:</b> no SMS provider is connected. Your OTP is <b className="tracking-widest">{demoCode}</b>.</p>}
              {!needName ? (
                <div><label htmlFor="code" className="text-sm font-medium">Enter 6-digit OTP</label><input id="code" className="input mt-1 tracking-widest" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus /></div>
              ) : (
                <>
                  <p className="rounded border border-brand/30 bg-brand-mint p-2 text-sm">Welcome to TRYMED! This number is new here, so tell us who we are serving.</p>
                  <div><label htmlFor="n1" className="text-sm font-medium">Your name <span className="text-danger">*</span></label><input id="n1" className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus required minLength={2} maxLength={120} /></div>
                  <ThemeChoice value={theme} onChange={setTheme} name="theme-otp" />
                </>
              )}
              <button className="btn-primary w-full" disabled={busy || code.length !== 6 || (needName && name.trim().length < 2)}>{needName ? 'Create my account' : 'Verify and continue'}</button>
              <button type="button" className="btn-ghost w-full" onClick={() => { setSent(false); setCode(''); setDemoCode(''); setNeedName(false); }}>Change number</button>
            </form>
          )
        ) : (
          <form onSubmit={submitEmail} className="mt-4 space-y-3">
            {mode === 'register' && <div><label htmlFor="n2" className="text-sm font-medium">Full name</label><input id="n2" className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} required /></div>}
            <div><label htmlFor="em" className="text-sm font-medium">Email</label><input id="em" type="email" className="input mt-1" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
            {mode !== 'forgot' && <div><label htmlFor="pw" className="text-sm font-medium">Password</label><input id="pw" type="password" className="input mt-1" value={password} onChange={(e) => setPassword(e.target.value)} minLength={mode === 'register' ? 8 : undefined} required /></div>}
            {mode === 'register' && <ThemeChoice value={theme} onChange={setTheme} name="theme-signup" />}
            <button className="btn-primary w-full" disabled={busy}>{mode === 'register' ? 'Create account' : mode === 'forgot' ? 'Send reset link' : 'Login'}</button>
            <div className="flex justify-between text-sm">
              {mode === 'login' ? <><button type="button" className="font-semibold text-brand hover:underline" onClick={() => setMode('register')}>Create account</button><button type="button" className="text-muted hover:underline" onClick={() => setMode('forgot')}>Forgot password?</button></> : <button type="button" className="font-semibold text-brand hover:underline" onClick={() => setMode('login')}>Back to login</button>}
            </div>
          </form>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
        {info && <p role="status" className="mt-3 text-sm text-brand">{info}</p>}
        <p className="mt-4 text-xs text-muted">Google sign-in is available once a Google client ID is configured. You can browse products without logging in.</p>
      </div>
    </div>
  );
}
