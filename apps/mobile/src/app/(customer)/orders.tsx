import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable } from 'react-native';
import { Body, Card, Empty, Loading, Row, Screen } from '../../components/ui';
import { api } from '../../lib/api';
import { c, ORDER_STATUS, rupees, when } from '../../theme';

export default function Orders() {
  const router = useRouter(); const [rows, setRows] = useState<any[] | null>(null);
  useFocusEffect(useCallback(() => { api<any[]>('/orders').then(setRows).catch(() => setRows([])); }, []));
  if (rows === null) return <Loading />;
  return <Screen>{rows.length === 0 ? <Empty>No orders yet.</Empty> : rows.map((o) => (
    <Pressable key={o.id} accessibilityRole="button" onPress={() => router.push(`/order/${o.id}`)}><Card>
      <Row style={{ justifyContent: 'space-between' }}><Body bold style={{ flex: 1 }}>{o.orderNumber} · {o.pharmacyName}</Body><Body bold>{rupees(o.totalPaise)}</Body></Row>
      <Row style={{ justifyContent: 'space-between' }}><Body muted>{when(o.createdAt)} · {o.itemCount} item(s)</Body><Body bold style={{ color: o.status === 'cancelled' ? c.red : c.green }}>{ORDER_STATUS[o.status] ?? o.status}</Body></Row></Card></Pressable>))}</Screen>;
}
