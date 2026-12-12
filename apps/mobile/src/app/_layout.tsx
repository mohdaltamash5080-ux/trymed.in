import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Loading } from '../components/ui';
import { AuthProvider, useAuth } from '../lib/auth';
import { CartProvider } from '../lib/cart';
import { LocationProvider } from '../lib/location';
import { c } from '../theme';

// Roles this app serves. Pharmacy and admin tools stay on the web dashboard (they handle prescriptions and money).
const NATIVE_ROLES = ['customer', 'delivery_partner'];

function Gate() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  const signedIn = !!user; const supported = !!user && NATIVE_ROLES.includes(user.role);
  const needsMfa = supported && user!.mfa === 'verify'; // account has two-step sign-in on and this session has not passed it
  const ready = supported && !needsMfa;
  const header = { headerStyle: { backgroundColor: c.white }, headerTintColor: c.charcoal, headerTitleStyle: { fontWeight: '700' as const }, contentStyle: { backgroundColor: c.cream } };
  return (
    <Stack screenOptions={header}>
      <Stack.Protected guard={!signedIn}><Stack.Screen name="login" options={{ headerShown: false }} /></Stack.Protected>
      <Stack.Protected guard={signedIn && !supported}><Stack.Screen name="unsupported" options={{ title: 'TRYMED' }} /></Stack.Protected>
      <Stack.Protected guard={needsMfa}><Stack.Screen name="mfa" options={{ title: 'Two-step sign-in' }} /></Stack.Protected>
      <Stack.Protected guard={ready}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(customer)" options={{ headerShown: false }} />
        <Stack.Screen name="delivery/index" options={{ title: "Delivery partner" }} />
        <Stack.Screen name="medicine/[id]" options={{ title: 'Medicine' }} />
        <Stack.Screen name="checkout" options={{ title: 'Checkout' }} />
        <Stack.Screen name="order/[id]" options={{ title: 'Order' }} />
        <Stack.Screen name="prescriptions/index" options={{ title: 'Prescriptions' }} />
        <Stack.Screen name="prescriptions/new" options={{ title: 'Upload prescription' }} />
        <Stack.Screen name="prescriptions/[id]" options={{ title: 'Prescription' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="support/index" options={{ title: 'Support' }} />
        <Stack.Screen name="support/[id]" options={{ title: 'Support request' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function Root() {
  return (
    <SafeAreaProvider><AuthProvider><LocationProvider><CartProvider>
      <StatusBar style="dark" /><Gate />
    </CartProvider></LocationProvider></AuthProvider></SafeAreaProvider>
  );
}
