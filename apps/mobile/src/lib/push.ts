import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from './api';
import { plainDel, plainGet, plainSet } from './storage';

if (Platform.OS !== 'web') Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }) });

/** Best effort: push needs a physical device, the user's permission, and an EAS project id (see README). The in-app notification list works without it. */
export async function registerForPush(): Promise<string> {
  if (Platform.OS === 'web' || !Device.isDevice) return 'Push notifications need a physical phone. You will still see updates in the Notifications list.';
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'Order updates', importance: Notifications.AndroidImportance.HIGH, lightColor: '#146C43' });
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return 'Notification permission was not granted.';
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? (Constants as any).easConfig?.projectId;
  if (!projectId) return 'Push is not configured in this build yet (needs an EAS project id). Updates still appear in the Notifications list.';
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await api('/notifications/push-token', { body: { token, platform: Platform.OS === 'ios' ? 'ios' : 'android' } });
  await plainSet('pushToken', token);
  return 'Push notifications are on for this device.';
}
export async function unregisterPush() {
  const t = await plainGet('pushToken'); if (!t) return;
  await api('/notifications/push-token', { method: 'DELETE', body: { token: t } }).catch(() => {}); await plainDel('pushToken');
}
