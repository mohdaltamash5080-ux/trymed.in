import { useRouter } from 'expo-router';
import { MapPin } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, H2, Loading, Notice, Row, Screen, Tag } from '../../components/ui';
import { api } from '../../lib/api';
import { useLocation } from '../../lib/location';
import { c, km } from '../../theme';

export default function Home() {
  const router = useRouter(); const { loc, ready, nearby, loadingNearby, useDevice, usePincode } = useLocation();
  const [q, setQ] = useState(''); const [cats, setCats] = useState<any[]>([]); const [pin, setPin] = useState(''); const [err, setErr] = useState<string | null>(null); const [change, setChange] = useState(false);
  useEffect(() => { api('/categories').then(setCats).catch(() => {}); }, []);
  const go = (extra = '') => router.push(`/search?q=${encodeURIComponent(q.trim())}${extra}`);
  if (!ready) return <Loading />;
  return (
    <Screen>
      <View style={{ paddingTop: 44, gap: 4 }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: c.green }}>TryMed</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Change delivery location" onPress={() => setChange((v) => !v)}><Row><MapPin size={16} color={c.green} /><Body bold>{loc ? loc.label : 'Set your location'}</Body></Row></Pressable>
      </View>
      {(!loc || change) && (
        <Card>
          <H2>Where should we deliver?</H2>
          <Button title="Use my current location" onPress={async () => { const e = await useDevice(); setErr(e); if (!e) setChange(false); }} />
          <Field label="Or enter a PIN code" keyboardType="number-pad" maxLength={6} value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, ''))} />
          <Button title="Check PIN code" variant="outline" disabled={pin.length !== 6} onPress={async () => { const e = await usePincode(pin); setErr(e); if (!e) setChange(false); }} />
          <ErrorText>{err}</ErrorText>
        </Card>
      )}
      <Row><TextInput accessibilityLabel="Search medicines" placeholder="Search medicines, health products" placeholderTextColor={c.muted} value={q} onChangeText={setQ} onSubmitEditing={() => go()} returnKeyType="search" style={{ flex: 1, minHeight: 46, borderWidth: 1, borderColor: c.line, borderRadius: 6, paddingHorizontal: 12, backgroundColor: c.white }} /><Button title="Search" onPress={() => go()} /></Row>
      <Button title="Upload a prescription" variant="outline" onPress={() => router.push('/prescriptions/new')} />
      {cats.length > 0 && <View style={{ gap: 6 }}><H2>Categories</H2><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{cats.map((k) => <Pressable key={k.slug} accessibilityRole="button" onPress={() => router.push(`/search?category=${k.slug}`)} style={{ borderWidth: 1, borderColor: c.line, backgroundColor: c.white, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 8 }}><Text style={{ color: c.charcoal }}>{k.name}</Text></Pressable>)}</ScrollView></View>}
      {loc && <View style={{ gap: 8 }}><H2>Pharmacies near you</H2>
        {loadingNearby ? <Loading /> : !nearby?.serviceable ? <Notice tone="orange">{nearby?.message ?? 'We do not deliver here yet.'}</Notice> : nearby.pharmacies.map((p: any) => (
          <Card key={p.id}><Row style={{ justifyContent: 'space-between' }}><Body bold>{p.name}</Body><Tag>{p.openNow ? `~${p.estimatedDeliveryMinutes} min` : 'Closed now'}</Tag></Row><Body muted>{p.locality} · {km(p.distanceMeters)} · {p.opensAt?.slice(0, 5)}–{p.closesAt?.slice(0, 5)}</Body>{p.isDemo && <Body muted>Demonstration pharmacy (fictional)</Body>}</Card>))}</View>}
    </Screen>
  );
}
