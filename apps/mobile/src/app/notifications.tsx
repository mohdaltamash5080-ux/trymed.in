import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { Body, Button, Card, Empty, Loading, Screen } from '../components/ui';
import { api } from '../lib/api';
import { when } from '../theme';

// Notification links come from the web routes; map them to this app's routes.
const route = (l?: string) => (l?.startsWith('/orders/') ? l.replace('/orders/', '/order/') : l?.startsWith('/support/') || l?.startsWith('/prescriptions/') ? l : null);

export default function Notifications() {
  const router = useRouter(); const [d, setD] = useState<any>(null);
  const load = useCallback(() => api('/notifications').then(setD).catch(() => setD({ items: [], unread: 0 })), []);
  useEffect(() => { load(); }, [load]);
  if (!d) return <Loading />;
  return (
    <Screen>
      {d.unread > 0 && <Button title="Mark all as read" variant="outline" onPress={async () => { await api('/notifications/read', { method: 'POST', body: {} }); load(); }} />}
      {d.items.length === 0 ? <Empty>Nothing yet. Updates about your orders will appear here.</Empty> : d.items.map((n: any) => (
        <Pressable key={n.id} accessibilityRole="button" onPress={() => { api('/notifications/read', { method: 'POST', body: { ids: [n.id] } }).catch(() => {}); const r = route(n.link); if (r) router.push(r as any); else load(); }}>
          <Card><Body bold={!n.read}>{n.read ? '' : '● '}{n.title}</Body><Body muted>{n.body}</Body><Body muted>{when(n.createdAt)}</Body></Card></Pressable>))}
    </Screen>
  );
}
