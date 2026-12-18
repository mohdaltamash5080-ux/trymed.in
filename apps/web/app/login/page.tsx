'use client';
import { PasswordInput } from '@/components/PasswordInput';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { ThemeChoice } from '@/components/ThemeChoice';
import { roleHome, safeNext } from '@/lib/roleHome';
import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { ClipboardCheck, MapPin, Wallet } from 'lucide-react';

type Tab = 'otp' | 'eotp' | 'email';
type Mode = 'login' | 'register' | 'forgot';

export default function Login() {
  const router = useRouter();
  const { refresh, user: current, logout } = useAuth(); const { mode: theme, setMode: setTheme } = useTheme();
  const [tab, setTab] = useState<Tab>('otp'); const [otpOk, setOtpOk] = useState(true);
  const [eotpOk, setEotpOk] = useState(false);
  useEffect(() => { api<{ otpAvailable: boolean; emailOtpAvailable?: boolean; onlinePayments?: boolean }>('/auth/config').then((c) => { setEotpOk(!!c.emailOtpAvailable); setPayOnline(!!c.onlinePayments); if (!c.otpAvailable) { setOtpOk(false); setTab(c.emailOtpAvailable ? 'eotp' : 'email'); } }).catch(() => {}); }, []);
  // Email code (MojoAuth): one flow for both signing in and creating an account.
  const [eSent, setESent] = useState(false); const [eCode, setECode] = useState(''); const [eDemo, setEDemo] = useState(''); const [eTicket, setETicket] = useState('');
  const [mode, setMode] = useState<Mode>('login');
  const [mobile, setMobile] = useState(''); const [code, setCode] = useState(''); const [name, setName] = useState('');
  const [sent, setSent] = useState(false); const [demoCode, setDemoCode] = useState(''); const [needName, setNeedName] = useState(false);
  const [payOnline, setPayOnline] = useState(false);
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
  const sendEmailCode = (e?: React.FormEvent) => { e?.preventDefault(); run(async () => {
    const r = await api('/auth/email-otp/request', { method: 'POST', body: JSON.stringify({ email }) });
    setESent(true); setECode(''); if (r.demoMode) setEDemo(r.demoCode); else setInfo('We sent a code to your email. It can take a minute; check spam too.');
  }); };
  const verifyEmailCode = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const body = eTicket ? { email, ticket: eTicket, fullName: name.trim(), themePreference: theme } : { email, code: eCode };
    const r = await api('/auth/email-otp/verify', { method: 'POST', body: JSON.stringify(body) });
    if (r?.newUser) { setETicket(r.ticket); return; }   // right code, new email: ask for a name
    await done();
  }); };
  const resetEmailCode = () => { setESent(false); setECode(''); setEDemo(''); setETicket(''); setInfo(''); setError(''); };
  const submitEmail = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    if (mode === 'forgot') { const r = await api('/auth/password/forgot', { method: 'POST', body: JSON.stringify({ email }) }); setInfo(r.message); return; }
    if (mode === 'register') await api('/auth/register', { method: 'POST', body: JSON.stringify({ fullName: name, email, password, themePreference: theme }) });
    else await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    await done();
  }); };

  const tabs = ([...(otpOk ? ['otp'] : []), ...(eotpOk ? ['eotp'] : []), 'email'] as Tab[]);

  return (
    <div className="fixed inset-0 z-[45] grid overflow-y-auto bg-white lg:grid-cols-2">
      <div className="flex min-h-full flex-col px-6 py-5 sm:px-10">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" aria-label="TRYMED home"><Logo /></Link>
          <p className="text-sm text-muted">
            {mode === 'register' ? 'Already have an account? ' : 'New to TRYMED? '}
            <button type="button" className="font-semibold text-charcoal underline" onClick={() => { setTab('email'); setMode(mode === 'register' ? 'login' : 'register'); setError(''); setInfo(''); }}>{mode === 'register' ? 'Login' : 'Create account'}</button>
          </p>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
      <div className="w-full max-w-sm">
        {current && <div className="mb-4 rounded border border-accent/40 bg-accent/10 p-3 text-sm" data-testid="signed-in-as"><p>You are already signed in as <b>{current.fullName}</b>. Logging in below replaces that sign-in.</p><button type="button" className="mt-1 font-semibold text-brand underline" onClick={() => logout()}>Log out first</button></div>}
        <h1 className="text-2xl font-bold">{mode === 'register' ? 'Create your account' : mode === 'forgot' ? 'Reset password' : 'Login or sign up'}</h1>
        <p className="mt-1 text-sm text-muted">{mode === 'register' ? 'Use your email and a password.' : mode === 'forgot' ? 'We will email you a reset link.' : 'Pick the way that is easiest for you.'}</p>
        <div className={`mt-6 grid rounded border border-line text-sm font-semibold ${tabs.length === 3 ? 'grid-cols-3' : tabs.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`} role="tablist">
          {tabs.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setError(''); setInfo(''); setMode('login'); }} className={`h-9 ${tab === t ? 'bg-brand text-white' : 'text-charcoal'}`}>{t === 'otp' ? 'Mobile OTP' : t === 'eotp' ? 'Email OTP' : 'Password'}</button>)}
        </div>

        {tab === 'eotp' ? (
          !eSent ? (
            <form onSubmit={sendEmailCode} className="mt-4 space-y-3">
              <div><label htmlFor="eo-email" className="text-sm font-medium">Email</label><input id="eo-email" type="email" className="input mt-1" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></div>
              <button className="btn-primary w-full" disabled={busy || !/^\S+@\S+\.\S+$/.test(email)}>Send code</button>
              <p className="text-xs text-muted">New here? Enter your email and we will create your account after you confirm the code.</p>
            </form>
          ) : (
            <form onSubmit={verifyEmailCode} className="mt-4 space-y-3">
              {eDemo && <p className="rounded border border-accent/40 bg-accent/10 p-2 text-xs"><b>Demo mode:</b> no email provider is connected. Your code is <b className="tracking-widest">{eDemo}</b>.</p>}
              {!eTicket ? (
                <div><label htmlFor="eo-code" className="text-sm font-medium">Code sent to {email}</label><input id="eo-code" className="input mt-1 tracking-widest" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={eCode} onChange={(e) => setECode(e.target.value.replace(/[^0-9A-Za-z]/g, ''))} autoFocus /></div>
              ) : (
                <>
                  <p className="rounded border border-brand/30 bg-brand-mint p-2 text-sm">Welcome to TRYMED! This email is new here, so tell us who we are serving.</p>
                  <div><label htmlFor="eo-name" className="text-sm font-medium">Your name <span className="text-danger">*</span></label><input id="eo-name" className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus required minLength={2} maxLength={120} /></div>
                  <ThemeChoice value={theme} onChange={setTheme} name="theme-eotp" />
                </>
              )}
              <button className="btn-primary w-full" disabled={busy || (!eTicket && eCode.length < 4) || (!!eTicket && name.trim().length < 2)}>{eTicket ? 'Create my account' : 'Verify and continue'}</button>
              {!eTicket && <button type="button" className="btn-ghost w-full" disabled={busy} onClick={() => sendEmailCode()}>Send a new code</button>}
              <button type="button" className="btn-ghost w-full" onClick={resetEmailCode}>Change email</button>
            </form>
          )
        ) : tab === 'otp' ? (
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
            {mode !== 'forgot' && <div><label htmlFor="pw" className="text-sm font-medium">Password</label><PasswordInput id="pw" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} minLength={mode === 'register' ? 8 : undefined} required /></div>}
            {mode === 'register' && <ThemeChoice value={theme} onChange={setTheme} name="theme-signup" />}
            <button className="btn-primary w-full" disabled={busy}>{mode === 'register' ? 'Create account' : mode === 'forgot' ? 'Send reset link' : 'Login'}</button>
            <div className="flex justify-between text-sm">
              {mode === 'login' ? <><button type="button" className="font-semibold text-brand hover:underline" onClick={() => setMode('register')}>Create account</button><button type="button" className="text-muted hover:underline" onClick={() => setMode('forgot')}>Forgot password?</button></> : <button type="button" className="font-semibold text-brand hover:underline" onClick={() => setMode('login')}>Back to login</button>}
            </div>
          </form>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
        {info && <p role="status" className="mt-3 text-sm text-brand">{info}</p>}
        <p className="mt-6 text-sm"><Link href="/" className="font-semibold text-brand hover:underline">Browse medicines without logging in</Link></p>
      </div>
        </div>
      </div>
      <aside className="hidden flex-col justify-between bg-brand-dark p-12 text-white lg:flex" aria-label="About TRYMED">
        <div className="max-w-md">
          <h2 className="text-4xl font-bold leading-tight">Medicines. Minutes away.</h2>
          <p className="mt-4 text-white/80">Order from licensed pharmacies on your street and get it delivered by someone who knows the lanes.</p>
        </div>
        <ul className="max-w-md space-y-6">
          <li className="flex gap-4"><MapPin className="mt-1 shrink-0 text-[#9BE0CC]" size={22} aria-hidden /><div><p className="font-semibold">The nearest open pharmacy</p><p className="text-sm text-white/75">We pick by real road time, and move to the next shop if one does not respond.</p></div></li>
          <li className="flex gap-4"><ClipboardCheck className="mt-1 shrink-0 text-[#9BE0CC]" size={22} aria-hidden /><div><p className="font-semibold">Prescriptions checked by a pharmacist</p><p className="text-sm text-white/75">Upload it with your order. The pharmacist confirms it before anything is packed.</p></div></li>
          <li className="flex gap-4"><Wallet className="mt-1 shrink-0 text-[#9BE0CC]" size={22} aria-hidden /><div><p className="font-semibold">{payOnline ? 'Pay online or on delivery' : 'Cash on delivery'}</p><p className="text-sm text-white/75">{payOnline ? 'Pay by UPI or card, or pay cash when it reaches your door.' : 'Pay when it reaches your door.'}</p></div></li>
        </ul>
      </aside>
    </div>
  );
}
