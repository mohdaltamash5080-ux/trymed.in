import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, H1, H2, Loading, Notice, Row, Screen, Tag } from '../../components/ui';
import { api } from '../../lib/api';
import { c, RX_STATUS, rupees, when } from '../../theme';

export default function PrescriptionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>(); const router = useRouter();
  const [d, setD] = useState<any>(null); const [error, setError] = useState<string | null>(null); const [msg, setMsg] = useState(''); const [subs, setSubs] = useState(false); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(`/prescriptions/${id}`).then(setD).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, [load]);
  if (!d) return error ? <Screen><ErrorText>{error}</ErrorText></Screen> : <Loading />;
  const q = d.quotation; const open = ['awaiting_review', 'under_review', 'clarification_required'].includes(d.status); const hasSubs = q?.items.some((i: any) => i.isSubstitute);
  const send = async () => { setError(null); try { await api(`/prescriptions/${id}/messages`, { body: { body: msg.trim() } }); setMsg(''); load(); } catch (e: any) { setError(e.message); } };
  const respond = async (accept: boolean) => {
    setBusy(true); setError(null);
    try { await api(`/quotations/${q.id}/respond`, { body: { accept, acceptSubstitutes: subs } }); if (accept) router.push(`/checkout?quotationId=${q.id}`); else load(); }
    catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Screen>
      <H1>Prescription for {d.patientName}</H1><Row style={{ justifyContent: 'space-between' }}><Body muted style={{ flex: 1 }}>Shared with {d.pharmacyName} · {when(d.createdAt)}</Body><Tag>{RX_STATUS[d.status] ?? d.status}</Tag></Row>
      {d.status === 'clarification_required' && <Notice tone="orange">The pharmacist needs more information. Reply below.</Notice>}
      {d.status === 'rejected' && <Notice tone="orange">Not accepted. {d.reviewNote}</Notice>}
      {d.status === 'approved' && d.validUntil && <Body muted>Verified by the pharmacist. Valid until {d.validUntil}.</Body>}
      {q && (
        <Card><H2>Quotation from {d.pharmacyName}</H2>
          {q.items.map((i: any) => <View key={i.id} style={{ gap: 2 }}><Row style={{ justifyContent: 'space-between' }}><Body style={{ flex: 1 }} bold>{i.name}{i.strength && i.strength !== '-' ? ` · ${i.strength}` : ''} × {i.quantity}</Body><Body bold>{rupees(i.unitPricePaise * i.quantity)}</Body></Row>{i.isSubstitute && <Body muted><Body bold style={{ color: c.orange }}>Substitute. </Body>{i.substituteNote}</Body>}</View>)}
          <Row style={{ justifyContent: 'space-between' }}><Body bold>Items</Body><Body bold>{rupees(q.totalPaise)}</Body></Row><Body muted>Delivery and platform fees are added at checkout.</Body>
          {q.status === 'sent' && <>
            <Body muted>Valid until {when(q.validUntil)}.</Body>
            {hasSubs && <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: subs }} onPress={() => setSubs(!subs)} style={{ flexDirection: 'row', gap: 10 }}><Text style={{ fontSize: 20 }}>{subs ? '☑' : '☐'}</Text><Body style={{ flex: 1 }}>I have read and approve the substituted medicines marked above.</Body></Pressable>}
            <Button title="Approve and continue" busy={busy} disabled={hasSubs && !subs} onPress={() => respond(true)} /><Button title="Decline" variant="outline" disabled={busy} onPress={() => respond(false)} /></>}
          {q.status === 'accepted' && <Button title="Continue to checkout" onPress={() => router.push(`/checkout?quotationId=${q.id}`)} />}
          {['rejected', 'expired'].includes(q.status) && <Body muted>This quotation is {q.status}. Message the pharmacist to ask for a new one.</Body>}
          {q.status === 'ordered' && <Body style={{ color: c.green }}>Ordered. Find it under Orders.</Body>}</Card>)}
      <Card><H2>Messages with the pharmacist</H2>
        {d.messages.length === 0 ? <Body muted>No messages yet.</Body> : d.messages.map((m: any) => <View key={m.id} style={{ alignSelf: m.senderKind === 'customer' ? 'flex-end' : 'flex-start', maxWidth: '88%', backgroundColor: m.senderKind === 'customer' ? c.mint : '#F1F1EE', borderRadius: 6, padding: 8 }}><Body>{m.body}</Body><Body muted>{m.senderKind === 'customer' ? 'You' : 'Pharmacist'} · {when(m.createdAt)}</Body></View>)}
        {open && <><Field label="Message" maxLength={1000} value={msg} onChangeText={setMsg} /><Button title="Send" disabled={!msg.trim()} onPress={send} /></>}</Card>
      <Body muted>Emergency? Call 112 or go to the nearest hospital. Do not wait for a delivery.</Body>
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
