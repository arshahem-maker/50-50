import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

/** Registers this device's Expo push token. Returns null when permission is denied or on a simulator. */
export async function registerPushToken(): Promise<{ token: string; platform: 'ios' | 'android' } | null> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  const status = existing === 'granted' ? existing : (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return null;
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  return { token: data, platform };
}

/** Maps a notification tap to the approval screen. */
export function approvalIdFromNotification(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const match = /^agentwallet:\/\/approvals\/([0-9a-f-]{36})$/i.exec(url);
  return match?.[1] ?? null;
}
