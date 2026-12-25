import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { io } from 'socket.io-client';
import { TrackMap } from '../../components/TrackMap';
import { Body, Button, Card, ErrorText, H1, H2, Loading, Notice, Row, Screen } from '../../components/ui';
import { api, currentAccessToken } from '../../lib/api';
import { SOCKET_URL } from '../../lib/config';
import { useCart } from '../../lib/cart';
import { c, ORDER_STATUS, rupees, when } from '../../theme';

const STEPS = ['placed', 'pharmacy_confirmed', 'packing', 'ready_for_pickup', 'delivery_assigned', 'picked_up', 'out_for_delivery', 'delivered'];
const TRACKED = ['delivery_assigned', 'picked_up', 'out_for_delivery'];

function Tracking({ id, onStatus }: { id: string; onStatus: () => void }) {
  const [t, setT] = useState<any>(null); const [live, setLive] = useState(false);
  const load = useCallback(() => api(`/orders/${id}/tracking`).then(setT).catch(() => {}), [id]);
  useEffect(() => {
    load(); const poll = setInterval(load, 10000);
    const s = io(`${SOCKET_URL}/live`, { auth: { token: currentAccessToken() }, transports: ['websocket', 'polling'] });
    s.on('connect', () => { setLive(true); s.emit('watch', id); }); s.on('disconnect', () => setLive(false));
    s.on('location', (p: any) => setT((cur: any) => cur && { ...cur, partner: cur.partner && { ...cur.partner, lat: p.lat, lng: p.lng } }));
    s.on('status', () => { load(); onStatus(); });
    return () => { clearInterval(poll); s.close(); };
  }, [id, load, onStatus]);
  if (!t?.partner) return null; const p = t.partner;
  return (
    <Card><Row style={{ justifyContent: 'space-between' }}><H2>{p.firstName} is delivering your order</H2></Row><Body muted>{live ? 'Live' : 'Updating every 10 seconds'}</Body>
      {t.etaMinutes != null && <Body><Body bold style={{ color: c.orange }}>About {t.etaMinutes} min</Body> · estimate from the partner's last position, not a guarantee</Body>}
      {p.lat != null ? <TrackMap pharmacy={t.pharmacy} drop={t.drop} partner={{ lat: p.lat, lng: p.lng }} /> : <Body muted>Waiting for the partner's location.</Body>}
      {t.deliveryCode && <View style={{ backgroundColor: c.mint, borderRadius: 6, padding: 12, gap: 4 }}><Body bold>Delivery code</Body><Body bold style={{ fontSize: 28, letterSpacing: 8, color: c.dark }}>{t.deliveryCode}</Body><Body muted>Tell this code to the partner only when you have your medicines in hand. Never share it earlier or over a call.</Body></View>}</Card>
  );
}

export default function OrderDetail() {
  const { id, placed } = useLocalSearchParams<{ id: string; placed?: string }>(); const router = useRouter();
  const cart = useCart(); const [note, setNote] = useState<string | null>(null);
  const [o, setO] = useState<any>(null); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [cfg, setCfg] = useState<any>(null);
  const load = useCallback(() => api(`/orders/${id}`).then(setO).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); const t = setInterval(load, 20000); api('/payments/config').then(setCfg).catch(() => {}); return () => clearInterval(t); }, [load]);
  const doCancel = async () => { try { await api(`/orders/${id}/cancel`, { method: 'POST', body: {} }); load(); } catch (e: any) { setError(e.message); } };
  const cancel = () => (Platform.OS === 'web' ? (confirm('Cancel this order?') && doCancel()) : Alert.alert('Cancel this order?', undefined, [{ text: 'Keep order' }, { text: 'Cancel order', style: 'destructive', onPress: doCancel }]));
  const demoPay = async (outcome: 'success' | 'failure') => {
    setBusy(true); setError(null);
    try { await api(`/payments/orders/${id}/retry`, { method: 'POST', body: {} }); await api('/payments/demo/complete', { method: 'POST', body: { orderId: id, outcome } }); if (outcome === 'failure') setError('The payment failed. You can try again.'); await load(); }
    catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  const again = async () => {
    setError(null); setNote(null);
    try {
      const r = await api<any>(`/orders/${id}/reorder`); const ok = r.items.filter((i: any) => i.status === 'ok'); const skipped = r.items.filter((i: any) => i.status !== 'ok');
      for (const i of ok) { cart.add({ medicineId: i.medicineId, name: i.name, pharmacyId: r.pharmacyId, pharmacyName: r.pharmacyName, pricePaise: i.pricePaise, mrpPaise: i.mrpPaise }); cart.setQty(r.pharmacyId, i.medicineId, i.quantity); }
      const why = (i: any) => `${i.name} (${i.status === 'prescription' ? 'needs a prescription, order on the website' : 'not available'})`;
      if (!ok.length) return setError(`None of these items can be reordered right now: ${skipped.map(why).join(', ')}.`);
      if (skipped.length) setNote(`Added ${ok.length} item(s) to your cart. Not added: ${skipped.map(why).join(', ')}.`); else router.push('/cart');
    } catch (e: any) { setError(e.message); }
  };
  if (!o) return error ? <Screen><ErrorText>{error}</ErrorText></Screen> : <Loading />;
  const refunding = ['refund_initiated', 'refunded'].includes(o.status); const failed = o.status === 'delivery_failed'; const cancelled = o.status === 'cancelled';
  const reached = new Set(o.history.map((h: any) => h.status));
  return (
    <Screen>
      {placed && o.status !== 'awaiting_payment' && <Notice>Order placed. The pharmacy will confirm it shortly.</Notice>}
      <H1>Order {o.orderNumber}</H1><Body muted>{o.pharmacyName} · {when(o.createdAt)}</Body>
      <Card>
        {o.status === 'awaiting_payment' ? (<><Body bold>Waiting for payment</Body><Body muted>Your items are held for a short time. The pharmacy sees the order only after payment.</Body>
          {cfg?.demo ? <><Notice tone="orange">Demonstration payment. No real money moves.</Notice><Button title="Simulate successful payment" busy={busy} onPress={() => demoPay('success')} /><Button title="Simulate failure" variant="outline" disabled={busy} onPress={() => demoPay('failure')} /></> : <Notice tone="orange">Complete this payment on the TryMed website.</Notice>}</>)
          : refunding ? <Body bold style={{ color: c.red }}>Order cancelled{o.cancelReason ? `: ${o.cancelReason}` : ''}. {o.status === 'refunded' ? `Refund of ${rupees(o.totalPaise)} processed to your original payment method.` : `Refund of ${rupees(o.totalPaise)} initiated; your bank sets how long it takes to show.`}</Body>
          : failed ? <Body bold style={{ color: c.red }}>Delivery failed. Our support team will contact you about next steps{o.paymentMethod === 'online' ? ' and any refund' : ''}.</Body>
          : cancelled ? <Body bold style={{ color: c.red }}>Order cancelled{o.cancelReason ? `: ${o.cancelReason}` : ''}</Body>
          : STEPS.map((s) => { const done = reached.has(s); const h = o.history.find((x: any) => x.status === s); return <Row key={s}><Body style={{ color: done ? c.green : c.muted, width: 20 }}>{done ? '●' : '○'}</Body><Body bold={done} muted={!done} style={{ flex: 1 }}>{ORDER_STATUS[s]}</Body>{h && <Body muted>{when(h.createdAt)}</Body>}</Row>; })}
      </Card>
      {TRACKED.includes(o.status) && <Tracking id={id} onStatus={load} />}
      <Card><H2>Items</H2>{o.items.map((i: any, n: number) => <Row key={n} style={{ justifyContent: 'space-between' }}><Body style={{ flex: 1 }}>{i.name} × {i.quantity}</Body><Body>{rupees(i.unitPricePaise * i.quantity)}</Body></Row>)}
        <Row style={{ justifyContent: 'space-between' }}><Body muted>Delivery fee</Body><Body>{o.deliveryFeePaise === 0 ? 'Free' : rupees(o.deliveryFeePaise)}</Body></Row>
        <Row style={{ justifyContent: 'space-between' }}><Body muted>Platform fee</Body><Body>{rupees(o.platformFeePaise)}</Body></Row>
        <Row style={{ justifyContent: 'space-between' }}><Body bold>Total ({o.paymentMethod === 'cod' ? 'cash on delivery' : 'paid online'})</Body><Body bold>{rupees(o.totalPaise)}</Body></Row></Card>
      <Card><H2>Delivering to</H2><Body>{o.deliveryAddress}</Body></Card>
      {['awaiting_payment', 'placed', 'pharmacy_confirmed'].includes(o.status) && <Button title="Cancel order" variant="danger" onPress={cancel} />}
      {!['awaiting_payment', 'cancelled', 'refund_initiated', 'refunded'].includes(o.status) && <Button title="Order again" variant="outline" onPress={again} />}
      {note && <Notice>{note}</Notice>}
      <Button title="Need help with this order?" variant="outline" onPress={() => router.push(`/support?order=${id}`)} />
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
