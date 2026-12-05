'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { VIEW_COOKIE, parseView } from '@/components/shell/nav';

/** Switches between the agent view and the human-only view. Remembered in a cookie for a year. */
export async function setView(form: FormData): Promise<void> {
  const view = parseView(String(form.get('view') ?? ''));
  const store = await cookies();
  store.set(VIEW_COOKIE, view, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    httpOnly: true,
  });
  redirect('/overview');
}
