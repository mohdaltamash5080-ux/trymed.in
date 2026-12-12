import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable } from 'react-native';
import { Body, Button, Card, Empty, Loading, Row, Screen, Tag } from '../../components/ui';
import { api } from '../../lib/api';
import { RX_STATUS, when } from '../../theme';

export default function Prescriptions() {
  const router = useRouter(); const [rows, setRows] = useState<any[] | null>(null);
  useFocusEffect(useCallback(() => { api<any[]>('/prescriptions').then(setRows).catch(() => setRows([])); }, []));
  if (rows === null) return <Loading />;
  return (
    <Screen><Button title="Upload a prescription" onPress={() => router.push('/prescriptions/new')} />
      {rows.length === 0 ? <Empty>No prescriptions yet. Upload one and a registered pharmacist will review it.</Empty> : rows.map((r) => (
        <Pressable key={r.id} accessibilityRole="button" onPress={() => router.push(`/prescriptions/${r.id}`)}><Card>
          <Row style={{ justifyContent: 'space-between' }}><Body bold style={{ flex: 1 }}>For {r.patientName}</Body><Tag>{RX_STATUS[r.status] ?? r.status}</Tag></Row>
          <Body muted>{r.pharmacyName} · {when(r.createdAt)} · {r.documentCount} file(s)</Body></Card></Pressable>))}
    </Screen>
  );
}
