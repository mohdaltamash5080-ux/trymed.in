import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, H2, Row, Screen } from '../../components/ui';
import { api } from '../../lib/api';
import { c, when } from '../../theme';

const CATS: [string, string][] = [['order', 'An order'], ['payment_refund', 'Payment or refund'], ['delivery', 'Delivery'], ['prescription', 'A prescription'], ['account', 'My account'], ['other', 'Something else']];
export const TICKET_STATUS: Record<string, string> = { open: 'Open', in_progress: 'In progress', waiting_customer: 'Waiting for you', resolved: 'Resolved', closed: 'Closed' };

export default function Support() {
  const { order } = useLocalSearchParams<{ order?: string }>(); const router = useRouter();
  const [rows, setRows] = useState<any[] | null>(null); const [f, setF] = useState({ category: order ? 'order' : 'other', subject: '', body: '' }); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { api('/support/tickets').then(setRows).catch(() => setRows([])); }, []);
  const submit = async () => { setBusy(true); setErr(null); try { const t = await api('/support/tickets', { method: 'POST', body: { ...f, subject: f.subject.trim(), orderId: order || undefined } }); router.push(`/support/${t.id}`); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Screen>
      <Card><H2>Contact support</H2>
        {order && <Body muted>This request will be linked to your order.</Body>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{CATS.map(([v, l]) => <Pressable key={v} accessibilityRole="radio" accessibilityState={{ selected: f.category === v }} onPress={() => setF({ ...f, category: v })} style={{ borderWidth: 1.5, borderColor: f.category === v ? c.green : c.line, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: c.white }}><Text style={{ color: c.charcoal }}>{l}</Text></Pressable>)}</View>
        <Field label="Subject" maxLength={150} value={f.subject} onChangeText={(v) => setF({ ...f, subject: v })} />
        <Field label="Details" multiline maxLength={2000} style={{ minHeight: 100, textAlignVertical: 'top' }} value={f.body} onChangeText={(v) => setF({ ...f, body: v })} />
        <Body muted>For a medical emergency call 112. Support cannot give medical advice. Do not include card numbers or passwords.</Body>
        <ErrorText>{err}</ErrorText><Button title="Send" busy={busy} disabled={f.subject.trim().length < 3 || !f.body.trim()} onPress={submit} /></Card>
      <H2>Your requests</H2>
      {rows?.length === 0 && <Body muted>No requests yet.</Body>}
      {rows?.map((t) => <Pressable key={t.id} accessibilityRole="button" onPress={() => router.push(`/support/${t.id}`)}><Card><Body bold>{t.subject}</Body><Row><Body muted>{t.ticketNumber} · {TICKET_STATUS[t.status] ?? t.status} · {when(t.createdAt)}</Body></Row></Card></Pressable>)}
    </Screen>
  );
}
