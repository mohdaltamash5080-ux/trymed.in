import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, H1, Loading, Screen } from '../../components/ui';
import { api } from '../../lib/api';
import { c, when } from '../../theme';

export default function Ticket() {
  const { id } = useLocalSearchParams<{ id: string }>(); const [t, setT] = useState<any>(null); const [body, setBody] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(`/support/tickets/${id}`).then(setT).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); const i = setInterval(load, 15000); return () => clearInterval(i); }, [load]);
  if (!t) return err ? <Screen><ErrorText>{err}</ErrorText></Screen> : <Loading />;
  const send = async () => { setBusy(true); setErr(null); try { await api(`/support/tickets/${id}/reply`, { method: 'POST', body: { body: body.trim() } }); setBody(''); await load(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Screen><H1>{t.subject}</H1><Body muted>{t.ticketNumber} · {t.status.replace('_', ' ')} · {when(t.createdAt)}</Body>
      {t.messages.map((m: any, i: number) => <View key={i} style={{ alignSelf: m.fromStaff ? 'flex-start' : 'flex-end', maxWidth: '88%' }}><Card style={{ backgroundColor: m.fromStaff ? c.white : c.mint }}><Body muted>{m.fromStaff ? 'TryMed support' : 'You'} · {when(m.createdAt)}</Body><Body>{m.body}</Body></Card></View>)}
      {t.status === 'closed' ? <Body muted>This request is closed.</Body> : <><Field label="Reply" multiline maxLength={2000} style={{ minHeight: 90, textAlignVertical: 'top' }} value={body} onChangeText={setBody} /><ErrorText>{err}</ErrorText><Button title="Send reply" busy={busy} disabled={!body.trim()} onPress={send} /></>}</Screen>
  );
}
