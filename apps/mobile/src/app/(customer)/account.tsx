import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Body, Button, Card, ErrorText, H2, Notice, Screen } from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { registerForPush } from '../../lib/push';

export default function Account() {
  const { user, logout } = useAuth(); const router = useRouter();
  const [unread, setUnread] = useState(0); const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { api('/notifications/unread').then((r) => setUnread(r.unread)).catch(() => {}); }, []);
  return (
    <Screen>
      <Card><H2>{user?.fullName}</H2><Body muted>{user?.email ?? (user?.mobile ? `+91 ${user.mobile}` : '')}</Body></Card>
      <Button title={unread > 0 ? `Notifications (${unread} new)` : 'Notifications'} variant="outline" onPress={() => router.push('/notifications')} />
      <Button title="My prescriptions" variant="outline" onPress={() => router.push('/prescriptions')} />
      <Button title="Support" variant="outline" onPress={() => router.push('/support')} />
      <Button title="Turn on push notifications" variant="outline" onPress={async () => { try { setMsg(await registerForPush()); } catch { setMsg('Could not turn on push notifications on this device.'); } }} />
      {msg && <Notice>{msg}</Notice>}
      <Body muted>Payments by UPI or card, PDF prescriptions and family profiles are on the TryMed website.</Body>
      <Button title="Sign out" variant="danger" onPress={logout} />
    </Screen>
  );
}
