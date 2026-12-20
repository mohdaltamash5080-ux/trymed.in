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

type View = 'start' | 'code' | 'finish' | 'password' | 'forgot' | 'resetcode';

const isMobile = (v: string) => /^[6-9]\d{9}$/.test(v.replace(/[\s-]/g, '').replace(/^\+?91(?=\d{10}$)/, ''));
const isEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());
const tenDigits = (v: string) => v.replace(/[\s-]/g, '').replace(/^\+?91(?=\d{10}$)/, '');

export default function Login() {
  const router = useRouter();
  const { refresh, user: current, logout } = useAuth(); const { mode: theme, setMode: setTheme } = useTheme();
  const [view, setView] = useState<View>('password');
  const [otpOk, setOtpOk] = useState(true); const [eotpOk, setEotpOk] = useState(true); const [payOnline, setPayOnline] = useState(false);
  useEffect(() => { api<{ otpAvailable: boolean; emailOtpAvailable?: boolean; onlinePayments?: boolean }>('/auth/config').then((c) => { setOtpOk(!!c.otpAvailable); setEotpOk(!!c.emailOtpAvailable); setPayOnline(!!c.onlinePayments); }).catch(() => {}); }, []);

  const [who, setWho] = useState('');             // mobile number or email, as typed
  const [code, setCode] = useState(''); const [demoCode, setDemoCode] = useState('');
  const [name, setName] = useState(''); const [password, setPassword] = useState(''); const [optEmail, setOptEmail] = useState('');
  const [error, setError] = useState(''); const [info, setInfo] = useState(''); const [busy, setBusy] = useState(false);
  const byMobile = isMobile(who); const byEmail = !byMobile && isEmail(who);

  const run = async (fn: () => Promise<void>) => { setError(''); setInfo(''); setBusy(true); try { await fn(); } catch (e: any) { setError(e.message); } finally { setBusy(false); } };
  const done = async () => { await refresh(); const me = await api<{ role: string; mfa?: string }>('/auth/me').catch(() => null); const next = safeNext(new URLSearchParams(window.location.search).get('next')); router.push(me && me.role !== 'admin' && me.mfa === 'verify' ? '/mfa' : next ?? roleHome(me?.role)); };
  const back = () => { setView('start'); setCode(''); setDemoCode(''); setError(''); setInfo(''); };

  // Step 1: the same box for logging in and signing up. Ten digits get an SMS code; an email address gets an email code.
  const sendCode = (e?: React.FormEvent) => { e?.preventDefault(); run(async () => {
    if (byMobile) {
      if (!otpOk) throw new Error('Codes by SMS are not available right now. Use your email or your password instead.');
      const r = await api('/auth/otp/request', { method: 'POST', body: JSON.stringify({ mobile: tenDigits(who) }) });
      setDemoCode(r?.demoMode ? r.demoCode : '');
    } else if (byEmail) {
      if (!eotpOk) throw new Error('Codes by email are not available right now. Use your mobile number or your password instead.');
      const r = await api('/auth/email-otp/request', { method: 'POST', body: JSON.stringify({ email: who.trim() }) });
      setDemoCode(r?.demoMode ? r.demoCode : ''); if (!r?.demoMode) setInfo('We sent a code to your email. It can take a minute; check spam too.');
    } else throw new Error('Enter a 10-digit mobile number or an email address');
    setCode(''); setView('code');
  }); };

  // Step 2: check the code. A known account is logged in; a new mobile number goes on to the details step.
  const verify = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    if (byMobile) {
      const r = await api('/auth/otp/verify', { method: 'POST', body: JSON.stringify({ mobile: tenDigits(who), code }) });
      if (r?.newUser) { setView('finish'); return; }
    } else {
      await api('/auth/email-otp/verify', { method: 'POST', body: JSON.stringify({ email: who.trim(), code }) });
    }
    await done();
  }); };

  // Step 3 (new accounts): the same code is sent again together with the details.
  const finish = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    await api('/auth/otp/verify', { method: 'POST', body: JSON.stringify({ mobile: tenDigits(who), code, fullName: name.trim(), password, email: optEmail.trim() || undefined, themePreference: theme }) });
    await done();
  }); };

  const loginPassword = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    await api('/auth/login', { method: 'POST', body: JSON.stringify({ identifier: byMobile ? tenDigits(who) : who.trim(), password }) });
    await done();
  }); };
  // Forgot password: an email gets a reset link; a mobile number gets an SMS code, which then lets the person choose a new password.
  const forgot = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    if (byMobile) {
      if (!otpOk) throw new Error('Codes by SMS are not available right now. Reset with your email, or contact support.');
      const r = await api('/auth/otp/request', { method: 'POST', body: JSON.stringify({ mobile: tenDigits(who) }) });
      setDemoCode(r?.demoMode ? r.demoCode : ''); setCode(''); setPassword(''); setView('resetcode'); return;
    }
    const r = await api('/auth/password/forgot', { method: 'POST', body: JSON.stringify({ email: who.trim() }) }); setInfo(r.message);
  }); };
  const resetByCode = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    await api('/auth/password/reset-by-otp', { method: 'POST', body: JSON.stringify({ mobile: tenDigits(who), code, password }) });
    await done();
  }); };

  const heading = view === 'finish' ? 'Finish your account' : view === 'code' ? 'Enter the code' : view === 'password' ? 'Login with password' : view === 'forgot' || view === 'resetcode' ? 'Reset password' : 'Sign up or login with a code';
  const sub = view === 'finish' ? 'Your mobile number is verified. Add a name and choose a password.' : view === 'code' ? (byMobile ? `We sent a 6-digit code to +91 ${tenDigits(who)}.` : `We sent a code to ${who.trim()}.`) : view === 'password' ? 'Use the mobile number or email and the password you chose.' : view === 'forgot' ? 'Enter your mobile number to get a code, or your email to get a reset link.' : view === 'resetcode' ? `We sent a 6-digit code to +91 ${tenDigits(who)}. Enter it and choose a new password.` : 'Enter your mobile number or email. New here? We will set up your account after you confirm the code.';

  return (
    <div className="fixed inset-0 z-[45] grid overflow-y-auto bg-white lg:grid-cols-2">
      <div className="flex min-h-full flex-col px-6 py-5 sm:px-10">
        <div className="flex items-center justify-between gap-4"><Logo /></div>
        <div className="flex flex-1 items-center justify-center py-10">
      <div className="w-full max-w-sm">
        {current && <div className="mb-4 rounded border border-accent/40 bg-accent/10 p-3 text-sm" data-testid="signed-in-as"><p>You are already signed in as <b>{current.fullName}</b>. Logging in below replaces that sign-in.</p><button type="button" className="mt-1 font-semibold text-brand underline" onClick={() => logout()}>Log out first</button></div>}
        <h1 className="text-2xl font-bold">{heading}</h1>
        <p className="mt-1 text-sm text-muted">{sub}</p>

        {view === 'start' && (
          <form onSubmit={sendCode} className="mt-6 space-y-3">
            <div><label htmlFor="who" className="text-sm font-medium">Mobile number or email</label>
              <input id="who" className="input mt-1" inputMode="email" autoComplete="username" value={who} onChange={(e) => setWho(e.target.value)} placeholder="10-digit mobile number or email" autoFocus /></div>
            <button className="btn-primary w-full" disabled={busy || !(byMobile || byEmail)}>{byEmail ? 'Send code to email' : 'Send OTP'}</button>
            <button type="button" className="btn-ghost w-full" onClick={() => { setError(''); setInfo(''); setView('password'); }}>Login with password instead</button>
          </form>
        )}

        {view === 'code' && (
          <form onSubmit={verify} className="mt-6 space-y-3">
            {demoCode && <p className="rounded border border-accent/40 bg-accent/10 p-2 text-xs"><b>Demo mode:</b> no {byMobile ? 'SMS' : 'email'} provider is connected. Your code is <b className="tracking-widest">{demoCode}</b>.</p>}
            <div><label htmlFor="code" className="text-sm font-medium">{byMobile ? 'Enter 6-digit OTP' : 'Enter the code from your email'}</label>
              <input id="code" className="input mt-1 tracking-widest" inputMode="numeric" autoComplete="one-time-code" maxLength={byMobile ? 6 : 8} value={code} onChange={(e) => setCode(byMobile ? e.target.value.replace(/\D/g, '') : e.target.value.replace(/[^0-9A-Za-z]/g, ''))} autoFocus /></div>
            <button className="btn-primary w-full" disabled={busy || code.length < (byMobile ? 6 : 4)}>Verify and continue</button>
            <button type="button" className="btn-ghost w-full" disabled={busy} onClick={() => sendCode()}>Send a new code</button>
            <button type="button" className="btn-ghost w-full" onClick={back}>{byMobile ? 'Change number' : 'Change email'}</button>
          </form>
        )}

        {view === 'finish' && (
          <form onSubmit={finish} className="mt-6 space-y-3">
            <div><label htmlFor="n1" className="text-sm font-medium">Your name</label><input id="n1" className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus required minLength={2} maxLength={120} /></div>
            <div><label htmlFor="np" className="text-sm font-medium">Choose a password</label><PasswordInput id="np" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /><p className="mt-1 text-xs text-muted">At least 8 characters with a letter and a number. You can use it to log in next time.</p></div>
            <div><label htmlFor="ne" className="text-sm font-medium">Email <span className="text-xs font-normal text-muted">(optional)</span></label><input id="ne" type="email" className="input mt-1" value={optEmail} onChange={(e) => setOptEmail(e.target.value)} autoComplete="email" maxLength={254} /></div>
            <ThemeChoice value={theme} onChange={setTheme} name="theme-signup" />
            <button className="btn-primary w-full" disabled={busy || name.trim().length < 2 || password.length < 8}>Create my account</button>
            <button type="button" className="btn-ghost w-full" onClick={back}>Change number</button>
          </form>
        )}

        {view === 'password' && (
          <form onSubmit={loginPassword} className="mt-6 space-y-3">
            <div><label htmlFor="em" className="text-sm font-medium">Mobile number or email</label><input id="em" className="input mt-1" inputMode="email" autoComplete="username" value={who} onChange={(e) => setWho(e.target.value)} required /></div>
            <div><label htmlFor="pw" className="text-sm font-medium">Password</label><PasswordInput id="pw" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
            <button className="btn-primary w-full" disabled={busy || !(byMobile || byEmail) || !password}>Login</button>
            <div className="flex justify-between text-sm">
              <button type="button" className="font-semibold text-brand hover:underline" onClick={() => { setError(''); setPassword(''); setView('start'); }}>Use a code instead</button>
              <button type="button" className="text-muted hover:underline" onClick={() => { setError(''); setView('forgot'); }}>Forgot password?</button>
            </div>
          </form>
        )}

        {view === 'password' && (
          <p className="mt-5 text-sm text-muted">New to TryMed? <button type="button" className="font-semibold text-charcoal underline" onClick={() => { setError(''); setPassword(''); setWho(''); setView('start'); }}>Create an account</button></p>
        )}

        {view === 'forgot' && (
          <form onSubmit={forgot} className="mt-6 space-y-3">
            <div><label htmlFor="fe" className="text-sm font-medium">Mobile number or email</label><input id="fe" className="input mt-1" inputMode="email" autoComplete="username" value={who} onChange={(e) => setWho(e.target.value)} required /></div>
            <button className="btn-primary w-full" disabled={busy || !(byMobile || byEmail)}>{byMobile ? 'Send OTP' : 'Send reset link'}</button>
            <button type="button" className="btn-ghost w-full" onClick={() => { setError(''); setInfo(''); setView('password'); }}>Back to login</button>
          </form>
        )}

        {view === 'resetcode' && (
          <form onSubmit={resetByCode} className="mt-6 space-y-3">
            {demoCode && <p className="rounded border border-accent/40 bg-accent/10 p-2 text-xs"><b>Demo mode:</b> no SMS provider is connected. Your code is <b className="tracking-widest">{demoCode}</b>.</p>}
            <div><label htmlFor="rc" className="text-sm font-medium">Enter 6-digit OTP</label><input id="rc" className="input mt-1 tracking-widest" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus /></div>
            <div><label htmlFor="rp" className="text-sm font-medium">New password</label><PasswordInput id="rp" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /><p className="mt-1 text-xs text-muted">At least 8 characters with a letter and a number.</p></div>
            <button className="btn-primary w-full" disabled={busy || code.length !== 6 || password.length < 8}>Set password and login</button>
            <button type="button" className="btn-ghost w-full" onClick={() => { setError(''); setView('forgot'); }}>Back</button>
          </form>
        )}

        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
        {info && <p role="status" className="mt-3 text-sm text-brand">{info}</p>}
        <p className="mt-6 text-sm"><Link href="/" className="font-semibold text-brand hover:underline">Browse medicines without logging in</Link></p>
      </div>
        </div>
      </div>
      <aside className="hidden flex-col justify-center gap-12 bg-brand-dark p-12 text-white lg:flex" aria-label="About TryMed">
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
