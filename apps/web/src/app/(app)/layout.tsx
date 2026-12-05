import { connection } from 'next/server';

import { AppShell } from '@/components/shell/app-shell';

/** Authenticated routes render per request: the user's session lives in cookies, never in a static build. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return <AppShell>{children}</AppShell>;
}
