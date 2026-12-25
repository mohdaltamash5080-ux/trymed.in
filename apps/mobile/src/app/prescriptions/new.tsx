import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Platform, Pressable, Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, H2, Notice, Row, Screen } from '../../components/ui';
import { api, apiUpload } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useLocation } from '../../lib/location';
import { c, km } from '../../theme';

const Check = ({ on, onPress, children }: { on: boolean; onPress: () => void; children: React.ReactNode }) => (
  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={onPress} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
    <View style={{ width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: c.green, backgroundColor: on ? c.green : c.white, alignItems: 'center', justifyContent: 'center' }}>{on && <Text style={{ color: c.white, fontWeight: '800' }}>✓</Text>}</View>
    <View style={{ flex: 1 }}>{children}</View></Pressable>);
const Choice = ({ on, onPress, title, sub }: { on: boolean; onPress: () => void; title: string; sub?: string }) => (
  <Pressable accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={onPress} style={{ borderWidth: 1.5, borderColor: on ? c.green : c.line, borderRadius: 6, padding: 12, backgroundColor: c.white }}>
    <Text style={{ fontWeight: '700', color: c.charcoal }}>{title}</Text>{sub ? <Text style={{ color: c.muted, marginTop: 2 }}>{sub}</Text> : null}</Pressable>);

export default function NewPrescription() {
  const router = useRouter(); const { user } = useAuth(); const { loc, nearby } = useLocation();
  const [files, setFiles] = useState<ImagePicker.ImagePickerAsset[]>([]); const [patients, setPatients] = useState<any[]>([]); const [patientId, setPatientId] = useState('');
  const [pharmacyId, setPharmacyId] = useState(''); const [instructions, setInstructions] = useState(''); const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const eligible = (nearby?.pharmacies ?? []).filter((p: any) => p.pharmacistAvailable); const chosen = eligible.find((p: any) => p.id === pharmacyId);
  useEffect(() => { api<any[]>('/patients').then(setPatients).catch(() => {}); }, []);

  const add = async (camera: boolean) => {
    setError(null);
    try {
      const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted && Platform.OS !== 'web') return setError(camera ? 'Allow camera access to take a photo.' : 'Allow photo access to choose a file.');
      const r = camera ? await ImagePicker.launchCameraAsync({ quality: 0.8 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsMultipleSelection: true, selectionLimit: 5 });
      if (r.canceled) return;
      setFiles((cur) => [...cur, ...r.assets].slice(0, 5));
    } catch (e: any) { setError(e.message); }
  };
  const submit = async () => {
    setError(null);
    if (!files.length) return setError('Add at least one photo of the prescription.');
    if (!pharmacyId) return setError('Choose a pharmacy to review your prescription.');
    if (!consent) return setError('Please give consent to share this prescription with the selected pharmacy.');
    setBusy(true);
    try {
      const fd = new FormData();
      for (const [i, a] of files.entries()) {
        const name = a.fileName ?? `prescription-${i + 1}.jpg`; const type = a.mimeType ?? 'image/jpeg';
        if (Platform.OS === 'web') fd.append('files', await (await fetch(a.uri)).blob(), name); else fd.append('files', { uri: a.uri, name, type } as any);
      }
      fd.append('pharmacyId', pharmacyId); fd.append('consent', 'true'); fd.append('instructions', instructions);
      if (patientId) fd.append('patientId', patientId); else fd.append('patientName', user!.fullName);
      const r = await apiUpload('/prescriptions', fd); router.replace(`/prescriptions/${r.id}`);
    } catch (e: any) { setError(e.message); setBusy(false); }
  };
  return (
    <Screen>
      <Body muted>A registered pharmacist reviews it, then sends you a quotation to approve. Nothing is dispensed until the prescription is verified.</Body>
      <H2>1. Photos of the prescription</H2>
      <Row><Button title="Take photo" onPress={() => add(true)} /><Button title="Choose photos" variant="outline" onPress={() => add(false)} /></Row>
      <Body muted>Up to 5 photos. Make sure the doctor's name, date and medicines are readable. For a PDF, use the website.</Body>
      {files.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{files.map((a, i) => (
        <View key={i}><Image source={{ uri: a.uri }} accessibilityLabel={`Prescription photo ${i + 1}`} style={{ width: 96, height: 96, borderRadius: 6, backgroundColor: c.mint }} />
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`} onPress={() => setFiles(files.filter((_, j) => j !== i))}><Text style={{ color: c.red, textAlign: 'center', paddingVertical: 4 }}>Remove</Text></Pressable></View>))}</View>}
      <H2>2. Who is this for?</H2>
      <Choice on={!patientId} onPress={() => setPatientId('')} title={`Myself (${user?.fullName})`} />
      {patients.map((p) => <Choice key={p.id} on={patientId === p.id} onPress={() => setPatientId(p.id)} title={p.name} sub={p.relation ?? undefined} />)}
      <Body muted>Family members are added on the TryMed website.</Body>
      <Field label="Note for the pharmacist (optional)" maxLength={500} multiline style={{ minHeight: 70, textAlignVertical: 'top' }} value={instructions} onChangeText={setInstructions} />
      <H2>3. Choose a pharmacy</H2>
      <Body muted>Your prescription is shared only with the one pharmacy you choose.</Body>
      {!loc ? <Notice tone="orange">Set your delivery location on the Home tab first.</Notice> : eligible.length === 0 ? <Notice tone="orange">{nearby?.message ?? 'No pharmacy with a pharmacist on duty can deliver to you right now.'}</Notice>
        : eligible.map((p: any) => <Choice key={p.id} on={pharmacyId === p.id} onPress={() => setPharmacyId(p.id)} title={p.name} sub={`${p.locality} · ${km(p.distanceMeters)} · ${p.openNow ? 'Open now' : `Opens ${p.opensAt?.slice(0, 5)}`}`} />)}
      <Card><Check on={consent} onPress={() => setConsent(!consent)}><Body>I consent to share this prescription and the patient's name with <Body bold>{chosen?.name ?? 'the selected pharmacy'}</Body> so its registered pharmacist can review it. It will not be shared with any other pharmacy.</Body></Check></Card>
      <ErrorText>{error}</ErrorText>
      <Button title="Submit for pharmacist review" busy={busy} onPress={submit} />
    </Screen>
  );
}
