import { createServerClient as createSsrClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { publicConfig } from './config';

/** Server-side Supabase client bound to the request cookies. RLS applies: users only see their own rows. */
export async function createServerSupabase() {
  const { url, key } = publicConfig();
  const store = await cookies();
  return createSsrClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Called from a Server Component: the middleware refreshes the session instead.
        }
      },
    },
  });
}
