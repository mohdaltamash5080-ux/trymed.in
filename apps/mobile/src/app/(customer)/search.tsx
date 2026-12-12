import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, TextInput } from 'react-native';
import { Body, Card, Empty, ErrorText, Loading, Notice, Row, Screen, Tag } from '../../components/ui';
import { api } from '../../lib/api';
import { useLocation } from '../../lib/location';
import { c, rupees } from '../../theme';

export default function Search() {
  const params = useLocalSearchParams<{ q?: string; category?: string }>(); const router = useRouter(); const { loc } = useLocation();
  const [q, setQ] = useState(params.q ?? ''); const [items, setItems] = useState<any[] | null>(null); const [error, setError] = useState<string | null>(null);
  useEffect(() => { setQ(params.q ?? ''); }, [params.q]);
  useEffect(() => {
    let off = false; setItems(null); setError(null);
    const t = setTimeout(() => {
      const p = new URLSearchParams(); if (q.trim()) p.set('q', q.trim()); if (params.category) p.set('category', params.category); if (loc) { p.set('lat', String(loc.lat)); p.set('lng', String(loc.lng)); }
      api<any[]>(`/medicines/search?${p}`).then((r) => !off && setItems(r)).catch((e) => !off && setError(e.message));
    }, 250);
    return () => { off = true; clearTimeout(t); };
  }, [q, params.category, loc]);
  return (
    <Screen>
      <TextInput accessibilityLabel="Search medicines" placeholder="Search medicines" placeholderTextColor={c.muted} value={q} onChangeText={setQ} style={{ minHeight: 46, borderWidth: 1, borderColor: c.line, borderRadius: 6, paddingHorizontal: 12, backgroundColor: c.white }} />
      {!loc && <Notice tone="orange">Set your location on the Home tab to see prices and availability near you.</Notice>}
      <ErrorText>{error}</ErrorText>
      {items === null && !error ? <Loading /> : items?.length === 0 ? <Empty>No medicines found{loc ? ' at pharmacies that deliver to you' : ''}.</Empty> : items?.map((m) => (
        <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={`${m.name}, from ${rupees(m.minPricePaise)}`} onPress={() => router.push(`/medicine/${m.id}`)}>
          <Card><Row style={{ justifyContent: 'space-between' }}><Body bold style={{ flex: 1 }}>{m.name}</Body>{m.requiresPrescription && <Tag>Prescription</Tag>}</Row>
            <Body muted>{[m.strength, m.packSize].filter(Boolean).join(' · ')}</Body>
            <Row style={{ justifyContent: 'space-between' }}><Body bold>from {rupees(m.minPricePaise)}</Body><Body muted>{m.pharmacyCount} pharmacies</Body></Row></Card></Pressable>))}
    </Screen>
  );
}
