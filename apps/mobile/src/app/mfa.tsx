import { useState } from 'react';
import { Body, Button, Card, ErrorText, Field, H1, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';

export default function Mfa() {
  const { verifyMfa, logout } = useAuth(); const [code, setCode] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); setErr(null); try { await verifyMfa(code); } catch (e: any) { setErr(e.message); setCode(''); } finally { setBusy(false); } };
  return (
    <Screen><H1>Enter your authentication code</H1>
      <Card><Body muted>Open your authenticator app and enter the current 6-digit code, or one of your recovery codes.</Body>
        <Field label="Code" autoCapitalize="none" autoComplete="one-time-code" maxLength={12} value={code} onChangeText={setCode} />
        <ErrorText>{err}</ErrorText><Button title="Verify" busy={busy} disabled={code.trim().length < 6} onPress={go} /></Card>
      <Body muted>Two-step sign-in is turned on or off from the TryMed website (Account, Two-step sign-in).</Body>
      <Button title="Sign out" variant="outline" onPress={logout} /></Screen>
  );
}
