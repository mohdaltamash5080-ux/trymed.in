import { Redirect } from 'expo-router';
import { useAuth } from '../lib/auth';

export default function Index() {
  const { user } = useAuth();
  return <Redirect href={user?.role === 'delivery_partner' ? '/delivery' : '/home'} />;
}
