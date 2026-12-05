'use client';

import { createBrowserClient } from '@supabase/ssr';

import { publicConfig } from './config';

/** Browser client. The session token is used only for Human API calls made by the user's own actions. */
export function browserSupabase() {
  const { url, key } = publicConfig();
  return createBrowserClient(url, key);
}

export async function accessToken(): Promise<string> {
  const { data } = await browserSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Not signed in');
  return token;
}
