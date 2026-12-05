import { createMobileClient, type AgentWalletClient } from '@agent-wallet/supabase';
import * as SecureStore from 'expo-secure-store';

/**
 * Supabase client for the app. The session lives in the device secure store (MASTER §3.10), never in plain storage.
 * Only the public URL and publishable key are read from EXPO_PUBLIC_* variables.
 */
const secureStorage = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

let client: AgentWalletClient | null = null;

export function supabase(): AgentWalletClient {
  if (client === null) {
    const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !publishableKey) throw new Error('EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY are required');
    client = createMobileClient({ url, publishableKey }, secureStorage);
  }
  return client;
}
