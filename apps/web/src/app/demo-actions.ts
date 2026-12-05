'use server';

import { redirect } from 'next/navigation';

import { createServerSupabase } from '@/lib/supabase-server';

/** Public demo account (ADR 0012). The password is a server-only env var; the browser never sees it. */
const DEMO_EMAIL = process.env.DEMO_ACCOUNT_EMAIL ?? 'demo@kyvra.test';

export interface DemoState {
  error: string | null;
}

/** One click: signs in to the shared test-mode demo account and opens the console. */
export async function startDemo(): Promise<DemoState> {
  const password = process.env.DEMO_ACCOUNT_PASSWORD;
  if (password === undefined || password === '') {
    return { error: 'The live demo is not switched on yet (DEMO_ACCOUNT_PASSWORD is not set).' };
  }
  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email: DEMO_EMAIL, password });
  if (error !== null) {
    return { error: 'Could not open the demo account. Try again in a moment.' };
  }
  redirect('/overview');
}

export async function signOut(): Promise<void> {
  const supabase = await createServerSupabase();
  await supabase.auth.signOut();
  redirect('/');
}
