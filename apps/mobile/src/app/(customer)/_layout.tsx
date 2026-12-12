import { Tabs } from 'expo-router';
import { Home, Package, Search, ShoppingCart, User } from 'lucide-react-native';
import { useCart } from '../../lib/cart';
import { c } from '../../theme';

export default function CustomerTabs() {
  const { count } = useCart();
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: c.green, tabBarInactiveTintColor: c.muted, headerStyle: { backgroundColor: c.white }, headerTitleStyle: { fontWeight: '700' }, sceneStyle: { backgroundColor: c.cream } }}>
      <Tabs.Screen name="home" options={{ title: 'Home', headerShown: false, tabBarIcon: ({ color }) => <Home color={color} size={22} /> }} />
      <Tabs.Screen name="search" options={{ title: 'Search', tabBarIcon: ({ color }) => <Search color={color} size={22} /> }} />
      <Tabs.Screen name="cart" options={{ title: 'Cart', tabBarBadge: count > 0 ? count : undefined, tabBarIcon: ({ color }) => <ShoppingCart color={color} size={22} /> }} />
      <Tabs.Screen name="orders" options={{ title: 'Orders', tabBarIcon: ({ color }) => <Package color={color} size={22} /> }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: ({ color }) => <User color={color} size={22} /> }} />
    </Tabs>
  );
}
