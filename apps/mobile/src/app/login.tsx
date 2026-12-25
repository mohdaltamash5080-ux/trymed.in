import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Pressable, Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, H1, Notice, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { c } from '../theme';

type Tab = 'otp' | 'email';
export default function Login() {
  const { login, register, requestOtp, verifyOtp } = useAuth();
  const [tab, setTab] = useState<Tab>('otp'); const [otpOk, setOtpOk] = useState(true);
  useEffect(() => { api<{ otpAvailable: boolean }>('/auth/config').then((c) => { if (!c.otpAvailable) { setOtpOk(false); setTab('email'); } }).catch(() => {}); }, []); const [mode, setMode] = useState<'login' | 'register'>('login');
  const [mobile, setMobile] = useState(''); const [code, setCode] = useState(''); const [name, setName] = useState(''); const [sent, setSent] = useState(false); const [demo, setDemo] = useState<string | undefined>();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<void>) => { setBusy(true); setError(null); try { await f(); } catch (e: any) { setError(e.message); } finally { setBusy(false); } };
  return (
    <Screen>
      <View style={{ paddingTop: 48 }}><Text style={{ fontSize: 30, fontWeight: '800', color: c.green }}>TryMed</Text><Body muted>Medicines. Minutes away.</Body></View>
      <H1>Sign in</H1>
      <View style={{ flexDirection: 'row', backgroundColor: c.mint, borderRadius: 6, padding: 3 }}>
        {((otpOk ? ['otp', 'email'] : ['email']) as Tab[]).map((t) => <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} onPress={() => { setTab(t); setError(null); }} style={{ flex: 1, padding: 10, borderRadius: 4, backgroundColor: tab === t ? c.white : 'transparent', alignItems: 'center' }}><Text style={{ fontWeight: '600', color: c.charcoal }}>{t === 'otp' ? 'Mobile OTP' : 'Email'}</Text></Pressable>)}
      </View>
      <Card>
        {tab === 'otp' ? (<>
          <Field label="Mobile number (+91)" keyboardType="number-pad" maxLength={10} value={mobile} onChangeText={(v) => setMobile(v.replace(/\D/g, ''))} editable={!sent} />
          {!sent ? <Button title="Send OTP" busy={busy} disabled={mobile.length !== 10} onPress={() => run(async () => { const r = await requestOtp(mobile); setDemo(r.demoCode); setSent(true); })} /> : (<>
            {demo && <Notice tone="orange">Demo mode: your code is {demo}. A real SMS provider is not connected.</Notice>}
            <Field label="6-digit code" keyboardType="number-pad" maxLength={6} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} autoComplete="sms-otp" />
            <Field label="Your name (new accounts)" value={name} onChangeText={setName} />
            <Button title="Verify and continue" busy={busy} disabled={code.length !== 6} onPress={() => run(() => verifyOtp(mobile, code, name.trim()))} />
            <Button title="Change number" variant="outline" onPress={() => { setSent(false); setCode(''); }} /></>)}
        </>) : (<>
          {mode === 'register' && <Field label="Full name" value={name} onChangeText={setName} autoComplete="name" />}
          <Field label="Email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={email} onChangeText={setEmail} />
          <Field label="Password" secureTextEntry autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChangeText={setPassword} />
          <Button title={mode === 'login' ? 'Sign in' : 'Create account'} busy={busy} disabled={!email || password.length < 8 || (mode === 'register' && name.trim().length < 2)} onPress={() => run(() => (mode === 'login' ? login(email, password) : register(name.trim(), email, password)))} />
          <Pressable onPress={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}><Text style={{ color: c.green, fontWeight: '600' }}>{mode === 'login' ? 'New here? Create an account' : 'Have an account? Sign in'}</Text></Pressable>
        </>)}
        <ErrorText>{error}</ErrorText>
      </Card>
      <Body muted>By continuing you agree to TryMed's terms and privacy policy. Medicines are sold and delivered by licensed partner pharmacies.</Body>
    </Screen>
  );
}
