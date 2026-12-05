import * as SecureStore from 'expo-secure-store';

const KEY = 'aw.access_token';

/** Session token lives in the device secure store (MASTER §3.10). The sign-in flow writes it. */
export async function accessToken(): Promise<string> {
  const token = await SecureStore.getItemAsync(KEY);
  if (!token) throw new Error('Not signed in');
  return token;
}

export async function saveAccessToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(KEY, token);
}
