import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, H2, Loading, Notice, Row, Screen } from '../components/ui';
import { api } from '../lib/api';
import { useCart } from '../lib/cart';
import { useLocation } from '../lib/location';
import { c, rupees } from '../theme';

interface Addr { id: string; label: string; line1: string; pincode: string; isDefault: boolean; lat: number | null }
const Choice = ({ on, onPress, title, sub, disabled }: { on: boolean; onPress: () => void; title: string; sub?: string; disabled?: boolean }) => (
  <Pressable accessibilityRole="radio" accessibilityState={{ selected: on, disabled }} onPress={disabled ? undefined : onPress} style={{ borderWidth: 1.5, borderColor: on ? c.green : c.line, borderRadius: 6, padding: 12, opacity: disabled ? 0.55 : 1, backgroundColor: c.white }}>
    <Text style={{ fontWeight: '700', color: c.charcoal }}>{title}</Text>{sub ? <Text style={{ color: c.muted, marginTop: 2 }}>{sub}</Text> : null}</Pressable>);

export default function Checkout() {
  const { pharmacyId, quotationId } = useLocalSearchParams<{ pharmacyId?: string; quotationId?: string }>(); const router = useRouter();
  const { items, clearPharmacy } = useCart(); const { loc } = useLocation();
  const lines = useMemo(() => items.filter((i) => i.pharmacyId === pharmacyId).map((i) => ({ medicineId: i.medicineId, quantity: i.qty })), [items, pharmacyId]);
  const [addrs, setAddrs] = useState<Addr[] | null>(null); const [addressId, setAddressId] = useState(''); const [preview, setPreview] = useState<any>(null);
  const [method, setMethod] = useState<'cod' | 'online'>('cod'); const [cfg, setCfg] = useState<any>(null); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false); const [form, setForm] = useState({ line1: '', pincode: '' });
  const key = useMemo(() => `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`, []);

  const loadAddrs = () => api<Addr[]>('/addresses').then((a) => { setAddrs(a); setAddressId((cur) => cur || (a.find((x) => x.isDefault && x.lat != null) ?? a.find((x) => x.lat != null))?.id || ''); });
  useEffect(() => { loadAddrs().catch(() => setAddrs([])); api('/payments/config').then(setCfg).catch(() => setCfg({ available: false })); }, []);
  const payload = useMemo(() => (quotationId ? { addressId, quotationId, paymentMethod: method } : { addressId, pharmacyId, items: lines, paymentMethod: method }), [addressId, quotationId, pharmacyId, lines, method]);
  useEffect(() => {
    if (!addressId || (!quotationId && !lines.length)) { setPreview(null); return; }
    let off = false; setError(null);
    api('/orders/preview', { method: 'POST', body: payload }).then((p) => !off && setPreview(p)).catch((e) => { if (!off) { setPreview(null); setError(e.message); } });
    return () => { off = true; };
  }, [addressId, payload, quotationId, lines.length]);

  const place = async () => {
    setBusy(true); setError(null);
    try {
      const o = await api('/orders', { method: 'POST', body: { ...payload, idempotencyKey: key } });
      if (pharmacyId) clearPharmacy(pharmacyId);
      router.replace(`/order/${o.id}?placed=1`);
    } catch (e: any) { setError(e.message); setBusy(false); }
  };
  const addAddress = async () => {
    setError(null);
    if (!loc) return setError('Set your delivery location on the Home tab first, so the address is pinned on the map.');
    try { const a = await api('/addresses', { method: 'POST', body: { label: 'home', line1: form.line1.trim(), pincode: form.pincode, lat: loc.lat, lng: loc.lng } }); setAdding(false); setForm({ line1: '', pincode: '' }); await loadAddrs(); setAddressId(a.id); } catch (e: any) { setError(e.message); }
  };
  if (!quotationId && !lines.length) return <Screen><Notice>Nothing to check out. Go back to your cart.</Notice><Button title="Back to cart" onPress={() => router.replace('/cart')} /></Screen>;
  return (
    <Screen>
      <H2>Delivery address</H2>
      {addrs === null ? <Loading /> : <View style={{ gap: 8 }}>{addrs.map((a) => <Choice key={a.id} on={addressId === a.id} disabled={a.lat == null} onPress={() => setAddressId(a.id)} title={`${a.label[0].toUpperCase()}${a.label.slice(1)}`} sub={`${a.line1}, ${a.pincode}${a.lat == null ? ' (no map location, add again)' : ''}`} />)}</View>}
      {adding ? <Card><Field label="House, street, area" value={form.line1} onChangeText={(v) => setForm({ ...form, line1: v })} /><Field label="PIN code" keyboardType="number-pad" maxLength={6} value={form.pincode} onChangeText={(v) => setForm({ ...form, pincode: v.replace(/\D/g, '') })} />
        <Body muted>{loc ? `Pinned to ${loc.label}.` : 'Set your location on the Home tab first.'}</Body>
        <Row><Button title="Save address" disabled={form.line1.trim().length < 5 || form.pincode.length !== 6} onPress={addAddress} /><Button title="Cancel" variant="outline" onPress={() => setAdding(false)} /></Row></Card>
        : <Button title="+ Add a new address" variant="outline" onPress={() => setAdding(true)} />}
      <H2>Payment</H2>
      <Choice on={method === 'cod'} onPress={() => setMethod('cod')} title="Cash on delivery" sub="Pay the delivery partner when you receive your medicines." />
      {cfg?.demo && <Choice on={method === 'online'} onPress={() => setMethod('online')} title="Online (demonstration payment)" sub="No real money moves. Stands in for a payment provider in this test environment." />}
      {cfg?.available && !cfg?.demo && <Notice tone="orange">Paying online with UPI or card is available on the TryMed website. This app supports cash on delivery.</Notice>}
      <Card><H2>Order summary</H2>
        {!preview ? <Body muted>{addressId ? (error ? '' : 'Checking availability…') : 'Choose an address to see your total.'}</Body> : (<>
          {preview.items.map((i: any, n: number) => <Row key={n} style={{ justifyContent: 'space-between' }}><Body style={{ flex: 1 }}>{i.name} × {i.quantity}</Body><Body>{rupees(i.unitPricePaise * i.quantity)}</Body></Row>)}
          <Row style={{ justifyContent: 'space-between' }}><Body muted>Delivery fee</Body><Body>{preview.deliveryFeePaise === 0 ? 'Free' : rupees(preview.deliveryFeePaise)}</Body></Row>
          <Row style={{ justifyContent: 'space-between' }}><Body muted>Platform fee</Body><Body>{rupees(preview.platformFeePaise)}</Body></Row>
          <Row style={{ justifyContent: 'space-between' }}><Body bold>To pay</Body><Body bold>{rupees(preview.totalPaise)}</Body></Row>
          <Body muted>Prices include applicable taxes. Free delivery above {rupees(preview.freeDeliveryAbovePaise)}.</Body></>)}</Card>
      <ErrorText>{error}</ErrorText>
      <Button title={method === 'online' ? 'Continue to payment' : 'Place order'} busy={busy} disabled={!preview} onPress={place} />
    </Screen>
  );
}
