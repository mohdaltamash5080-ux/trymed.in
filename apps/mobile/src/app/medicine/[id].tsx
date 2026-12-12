import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Body, Button, Card, Empty, ErrorText, H1, H2, Loading, Notice, Row, Screen, Tag } from '../../components/ui';
import { api } from '../../lib/api';
import { useCart } from '../../lib/cart';
import { useLocation } from '../../lib/location';
import { rupees } from '../../theme';

export default function Medicine() {
  const { id } = useLocalSearchParams<{ id: string }>(); const router = useRouter(); const { loc } = useLocation(); const { add } = useCart();
  const [d, setD] = useState<any>(null); const [error, setError] = useState<string | null>(null); const [added, setAdded] = useState<string | null>(null);
  useEffect(() => { api(`/medicines/${id}${loc ? `?lat=${loc.lat}&lng=${loc.lng}` : ''}`).then(setD).catch((e) => setError(e.message)); }, [id, loc]);
  if (!d) return error ? <Screen><ErrorText>{error}</ErrorText></Screen> : <Loading />;
  return (
    <Screen>
      <H1>{d.name}</H1><Body muted>{[d.brand, d.strength, d.packSize].filter(Boolean).join(' · ')}</Body>
      {d.requiresPrescription && <Notice tone="orange">This medicine needs a valid prescription verified by a pharmacist. Upload your prescription from the Account tab (My prescriptions) and the pharmacist will send you a quotation.</Notice>}
      {d.isDemo && <Notice tone="orange">Demonstration product. Not a real listing.</Notice>}
      <Card>{d.composition ? <Body><Body bold>Composition: </Body>{d.composition}</Body> : null}{d.manufacturer ? <Body muted>By {d.manufacturer}</Body> : null}{d.storage ? <Body muted>Storage: {d.storage}</Body> : null}</Card>
      <H2>Available from</H2>
      {!loc ? <Notice tone="orange">Set your location on the Home tab to see offers near you.</Notice> : d.offers.length === 0 ? <Empty>Not available at pharmacies that deliver to your location right now.</Empty> : d.offers.map((o: any) => (
        <Card key={o.pharmacyId}><Row style={{ justifyContent: 'space-between' }}><Body bold style={{ flex: 1 }}>{o.pharmacyName}</Body><Tag>{o.available > 0 ? `${o.available} in stock` : 'Out of stock'}</Tag></Row>
          <Row style={{ justifyContent: 'space-between' }}><Body bold>{rupees(o.sellingPricePaise)} <Body muted>MRP {rupees(o.mrpPaise)}</Body></Body>
            {d.requiresPrescription ? null : <Button title={added === o.pharmacyId ? 'Added' : 'Add'} disabled={o.available <= 0} onPress={() => { add({ medicineId: d.id, name: d.name, pharmacyId: o.pharmacyId, pharmacyName: o.pharmacyName, pricePaise: o.sellingPricePaise, mrpPaise: o.mrpPaise }); setAdded(o.pharmacyId); }} style={{ minHeight: 38 }} />}</Row></Card>))}
      {added && <Button title="Go to cart" variant="outline" onPress={() => router.push('/cart')} />}
    </Screen>
  );
}
