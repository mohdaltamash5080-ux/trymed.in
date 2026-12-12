import { useRouter } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { Body, Button, Card, Empty, H2, Row, Screen } from '../../components/ui';
import { useCart } from '../../lib/cart';
import { c, rupees } from '../../theme';

export default function Cart() {
  const { items, setQty } = useCart(); const router = useRouter();
  const groups = [...new Set(items.map((i) => i.pharmacyId))].map((pid) => ({ pid, name: items.find((i) => i.pharmacyId === pid)!.pharmacyName, lines: items.filter((i) => i.pharmacyId === pid) }));
  if (!items.length) return <Screen><Empty>Your cart is empty. Search for a medicine to get started.</Empty></Screen>;
  return (
    <Screen>
      {groups.map((g) => { const total = g.lines.reduce((n, l) => n + l.pricePaise * l.qty, 0); return (
        <Card key={g.pid}><H2>{g.name}</H2>
          {g.lines.map((l) => <Row key={l.medicineId} style={{ justifyContent: 'space-between' }}><Body style={{ flex: 1 }}>{l.name}</Body>
            <Row><Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${l.name}`} onPress={() => setQty(g.pid, l.medicineId, l.qty - 1)} style={{ padding: 8 }}><Text style={{ fontSize: 20, color: c.green }}>−</Text></Pressable><Body bold>{l.qty}</Body><Pressable accessibilityRole="button" accessibilityLabel={`Increase ${l.name}`} onPress={() => setQty(g.pid, l.medicineId, l.qty + 1)} style={{ padding: 8 }}><Text style={{ fontSize: 20, color: c.green }}>+</Text></Pressable></Row>
            <Body bold style={{ width: 70, textAlign: 'right' }}>{rupees(l.pricePaise * l.qty)}</Body></Row>)}
          <Row style={{ justifyContent: 'space-between' }}><Body muted>Items total</Body><Body bold>{rupees(total)}</Body></Row>
          <Body muted>Delivery and platform fees are added at checkout.</Body>
          <Button title="Checkout this pharmacy" onPress={() => router.push(`/checkout?pharmacyId=${g.pid}`)} /></Card>); })}
      <Body muted>Each pharmacy fulfils its own order, so items from different pharmacies are checked out separately.</Body>
    </Screen>
  );
}
