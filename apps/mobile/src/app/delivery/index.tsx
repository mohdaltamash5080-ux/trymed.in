import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, H1, H2, Loading, Notice, Row, Screen, Tag } from '../../components/ui';
import { api, apiUpload } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { c, km, rupees } from '../../theme';

const DOCS: [string, string][] = [['identity', 'Identity proof'], ['driving_licence', 'Driving licence'], ['vehicle_rc', 'Vehicle RC (optional)'], ['profile_photo', 'Profile photo (optional)']];
const VEHICLES: [string, string][] = [['bike', 'Motorbike'], ['scooter', 'Scooter'], ['bicycle', 'Bicycle']];

function Apply({ reload }: { reload: () => void }) {
  const { user } = useAuth(); const [f, setF] = useState({ fullName: user?.fullName ?? '', vehicleType: 'bike', vehicleNumber: '', licenceNumber: '', servicePincode: '' }); const [err, setErr] = useState<string | null>(null);
  const submit = async () => { setErr(null); try { await api('/delivery/register', { body: { ...f, fullName: f.fullName.trim(), vehicleNumber: f.vehicleNumber || undefined, licenceNumber: f.licenceNumber || undefined } }); reload(); } catch (e: any) { setErr(e.message); } };
  return (
    <Screen><H1>Become a delivery partner</H1>
      <Card><Field label="Full name" value={f.fullName} onChangeText={(v) => setF({ ...f, fullName: v })} />
        <View style={{ flexDirection: 'row', gap: 6 }}>{VEHICLES.map(([v, l]) => <Pressable key={v} accessibilityRole="radio" accessibilityState={{ selected: f.vehicleType === v }} onPress={() => setF({ ...f, vehicleType: v })} style={{ borderWidth: 1.5, borderColor: f.vehicleType === v ? c.green : c.line, borderRadius: 6, padding: 10, backgroundColor: c.white }}><Text>{l}</Text></Pressable>)}</View>
        <Field label="Vehicle number" autoCapitalize="characters" value={f.vehicleNumber} onChangeText={(v) => setF({ ...f, vehicleNumber: v })} />
        <Field label="Driving licence number" autoCapitalize="characters" value={f.licenceNumber} onChangeText={(v) => setF({ ...f, licenceNumber: v })} />
        <Field label="Area PIN code" keyboardType="number-pad" maxLength={6} value={f.servicePincode} onChangeText={(v) => setF({ ...f, servicePincode: v.replace(/\D/g, '') })} />
        <ErrorText>{err}</ErrorText><Button title="Submit application" disabled={f.fullName.trim().length < 2 || f.servicePincode.length !== 6} onPress={submit} /></Card></Screen>
  );
}

function Pending({ me, reload }: { me: any; reload: () => void }) {
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState<string | null>(null);
  const up = async (kind: string) => {
    setErr(null); setBusy(kind);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync(); if (!perm.granted && Platform.OS !== 'web') { setErr('Allow photo access to choose a document photo.'); return; }
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 }); if (r.canceled) return;
      const a = r.assets[0]; const fd = new FormData(); fd.append('kind', kind);
      if (Platform.OS === 'web') fd.append('file', await (await fetch(a.uri)).blob(), a.fileName ?? `${kind}.jpg`);
      else fd.append('file', { uri: a.uri, name: a.fileName ?? `${kind}.jpg`, type: a.mimeType ?? 'image/jpeg' } as any);
      await apiUpload('/delivery/documents', fd); reload();
    } catch (e: any) { setErr(e.message); } finally { setBusy(null); }
  };
  return (
    <Screen><H1>Application {me.status.replace(/_/g, ' ')}</H1>
      {me.reviewNote && <Notice tone="orange">Note from our team: {me.reviewNote}</Notice>}
      <Body muted>You can go online once an administrator approves your application. Identity proof and a driving licence are required.</Body>
      {DOCS.map(([k, l]) => <Card key={k}><Row style={{ justifyContent: 'space-between' }}><Body bold>{l}</Body>{me.documents.includes(k) && <Tag>Uploaded</Tag>}</Row><Button title={me.documents.includes(k) ? 'Replace photo' : 'Choose photo'} variant="outline" busy={busy === k} onPress={() => up(k)} /></Card>)}
      <ErrorText>{err}</ErrorText></Screen>
  );
}

function Dashboard({ me, reload }: { me: any; reload: () => void }) {
  const [jobs, setJobs] = useState<any[]>([]); const [cur, setCur] = useState<any>(null); const [earn, setEarn] = useState<any>(null); const [cash, setCash] = useState<any>(null); const [err, setErr] = useState<string | null>(null); const [otp, setOtp] = useState(''); const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const cu = await api('/delivery/current').catch(() => null); setCur(cu?.orderId ? cu : null);
    if (me.isOnline && !cu?.orderId) setJobs(await api('/delivery/jobs').catch(() => [])); else setJobs([]);
    setEarn(await api('/delivery/earnings').catch(() => null)); setCash(await api('/delivery/cash').catch(() => null));
  }, [me.isOnline]);
  useEffect(() => { refresh(); const t = setInterval(refresh, 8000); return () => clearInterval(t); }, [refresh]);
  useEffect(() => { // share position while online and the app is open (foreground only)
    if (!me.isOnline) return; let sub: Location.LocationSubscription | undefined; let off = false;
    Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 7000, distanceInterval: 15 }, (p) => { api('/delivery/location', { body: { lat: p.coords.latitude, lng: p.coords.longitude } }).catch(() => {}); }).then((s) => { if (off) s.remove(); else sub = s; }).catch(() => {});
    return () => { off = true; sub?.remove(); };
  }, [me.isOnline]);

  const run = async (fn: () => Promise<any>) => { setErr(null); setBusy(true); try { await fn(); await refresh(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  const toggle = () => run(async () => {
    if (me.isOnline) await api('/delivery/online', { body: { online: false } });
    else {
      const p = await Location.requestForegroundPermissionsAsync(); if (p.status !== 'granted') throw new Error('Allow location access to go online.');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }); await api('/delivery/online', { body: { online: true, lat: pos.coords.latitude, lng: pos.coords.longitude } });
    }
    reload();
  });
  const step = (action: string) => run(() => api('/delivery/current/step', { body: { action } }));
  const dest = cur && (cur.assignmentStatus === 'accepted' ? `${cur.pharmacyLat},${cur.pharmacyLng}` : `${cur.dropLat},${cur.dropLng}`);
  const fail = () => { const r = typeof prompt === 'function' && Platform.OS === 'web' ? prompt('Why could the delivery not be completed?') : null; if (r && r.trim().length >= 3) run(() => api('/delivery/current/fail', { body: { reason: r.trim() } })); else if (Platform.OS !== 'web') setFailing(true); };
  const [failing, setFailing] = useState(false); const [reason, setReason] = useState('');
  return (
    <Screen>
      <Card><Row style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}><Body bold>{me.fullName}{me.isDemo ? '  (demo)' : ''}</Body><Body muted>{me.isOnline ? 'Online: receiving deliveries' : 'Offline'}</Body></View><Button title={me.isOnline ? 'Go offline' : 'Go online'} variant={me.isOnline ? 'outline' : 'primary'} disabled={busy} onPress={toggle} /></Row>
        {me.isOnline && <Body muted>Your location is shared only while this app is open and you are online.</Body>}</Card>
      <ErrorText>{err}</ErrorText>
      {cur ? (
        <Card><H2>Current delivery · {cur.orderNumber}</H2>
          <Body><Body bold>Pick up: </Body>{cur.pharmacyName}{'\n'}{cur.pharmacyAddress}, {cur.pharmacyLocality}</Body>
          <Body><Body bold>Deliver to: </Body>{cur.customerFirstName}{'\n'}{cur.dropAddress}</Body>
          <Button title="Open directions" variant="outline" onPress={() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${dest}`)} />
          {cur.collectCash && <Notice tone="orange">Collect cash: {rupees(cur.cashToCollectPaise)}</Notice>}
          {cur.assignmentStatus === 'accepted' && <><Button title="Picked up from pharmacy" busy={busy} onPress={() => step('pickup')} /><Button title="Release this delivery" variant="outline" disabled={busy} onPress={() => run(() => api('/delivery/current/release', { body: {} }))} /></>}
          {cur.assignmentStatus === 'picked_up' && <Button title="Start delivery" busy={busy} onPress={() => step('start')} />}
          {cur.assignmentStatus === 'out_for_delivery' && <>
            <Field label="Customer's 4-digit delivery code" keyboardType="number-pad" maxLength={4} value={otp} onChangeText={(v) => setOtp(v.replace(/\D/g, ''))} />
            <Button title="Confirm delivery" busy={busy} disabled={otp.length !== 4} onPress={() => run(async () => { await api('/delivery/current/deliver', { body: { otp } }); setOtp(''); })} />
            {failing ? <><Field label="Why could the delivery not be completed?" value={reason} onChangeText={setReason} /><Button title="Report failed delivery" variant="danger" disabled={reason.trim().length < 3} onPress={() => run(async () => { await api('/delivery/current/fail', { body: { reason: reason.trim() } }); setFailing(false); setReason(''); })} /></> : <Button title="Report failed delivery" variant="danger" onPress={fail} />}</>}</Card>
      ) : me.isOnline && (<>
        <H2>Available deliveries</H2>
        {jobs.length === 0 ? <Body muted>No deliveries near you right now. This list refreshes automatically.</Body> : jobs.map((j) => (
          <Card key={j.orderId}><Body bold>{j.pharmacyName}</Body><Body muted>{km(j.toPharmacyM)} to pharmacy · {km(j.toCustomerM)} to customer ({j.dropPincode})</Body>
            <Body><Body bold>{rupees(j.earningPaise)}</Body> earning{j.collectCash ? ` · collect ${rupees(j.cashToCollectPaise)} cash` : ''}</Body>
            <Button title="Accept delivery" busy={busy} onPress={() => run(() => api(`/delivery/jobs/${j.orderId}/accept`, { body: {} }))} /></Card>))}
        <Body muted>Order contents are not shown to delivery partners.</Body></>)}
      {cash && cash.collectedPaise > 0 && <Card><H2>Cash to hand over</H2><Body>Collected on COD orders: <Body bold>{rupees(cash.collectedPaise)}</Body> · handed over: <Body bold>{rupees(cash.depositedPaise)}</Body></Body><Body>Still to hand over: <Body bold>{rupees(cash.outstandingPaise)}</Body></Body><Body muted>Hand cash over as instructed by TRYMED. Finance records each hand-over.</Body></Card>}
      {earn && <Card><H2>Earnings</H2><Body>Today: <Body bold>{rupees(earn.today.paise)}</Body> ({earn.today.trips} deliveries)</Body><Body>Last 7 days: <Body bold>{rupees(earn.week.paise)}</Body> ({earn.week.trips})</Body><Body muted>Your earning for a delivery depends on the value of the order: bigger orders pay more. Payouts are not automated yet.</Body></Card>}
    </Screen>
  );
}

export default function DeliveryHome() {
  const { logout } = useAuth(); const [me, setMe] = useState<any>(null);
  const load = useCallback(() => api('/delivery/me').then(setMe).catch(() => setMe({ registered: false })), []);
  useEffect(() => { load(); }, [load]);
  if (!me) return <Loading />;
  const body = !me.registered ? <Apply reload={load} /> : me.status !== 'approved' ? <Pending me={me} reload={load} /> : <Dashboard me={me} reload={load} />;
  return <View style={{ flex: 1 }}>{body}<View style={{ padding: 12, backgroundColor: c.cream }}><Button title="Sign out" variant="outline" onPress={logout} /></View></View>;
}
