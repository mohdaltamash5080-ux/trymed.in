import { Body, Button, Card, H1, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';

export default function Unsupported() {
  const { user, logout } = useAuth();
  return (
    <Screen><H1>Use the web dashboard</H1>
      <Card><Body>{user?.role === 'admin' ? 'Administrator' : 'Pharmacy'} tools handle prescriptions, payments and settings, so they are only available on the TRYMED web dashboard.</Body>
        <Body muted>Sign out to use this app with a customer or delivery partner account.</Body></Card>
      <Button title="Sign out" variant="outline" onPress={logout} /></Screen>
  );
}
