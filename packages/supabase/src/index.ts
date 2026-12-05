import {
  createBrowserClient as createSsrBrowserClient,
  createServerClient as createSsrServerClient,
} from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.types';

export type { Database, Json } from './database.types';
export type AgentWalletClient = SupabaseClient<Database>;

/** Storage adapter contract for mobile (expo-secure-store in the app). */
export interface StorageAdapter {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
  removeItem(key: string): Promise<void> | void;
}

export interface ClientConfig {
  url: string;
  publishableKey: string;
}

/** Browser client for Next.js client components. Uses cookies via @supabase/ssr. */
export function createBrowserClient(config: ClientConfig): AgentWalletClient {
  return createSsrBrowserClient<Database>(config.url, config.publishableKey);
}

/** Server client for Next.js Server Components, route handlers and middleware. */
export function createServerClient(
  config: ClientConfig,
  cookies: {
    getAll(): { name: string; value: string }[];
    setAll(cookies: { name: string; value: string; options?: object }[]): void;
  },
): AgentWalletClient {
  return createSsrServerClient<Database>(config.url, config.publishableKey, { cookies });
}

/** Mobile client with a pluggable storage adapter (secure store in the app). */
export function createMobileClient(
  config: ClientConfig,
  storage: StorageAdapter,
): AgentWalletClient {
  return createClient<Database>(config.url, config.publishableKey, {
    auth: {
      storage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
}
