import Link from 'next/link';
import { cookies } from 'next/headers';

import { Icon } from '@/components/ui';

import { VIEW_COOKIE, navFor, parseView } from './nav';
import { ViewToggle } from './view-toggle';

/**
 * App shell: sidebar on desktop, top bar that wraps below 900px (MASTER §3.9).
 * The sidebar collapses to a horizontal scroller on narrow screens. The Agent / Human toggle picks which
 * pages the sidebar shows (ADR 0012).
 */
export async function AppShell({ children }: { children: React.ReactNode }) {
  const view = parseView((await cookies()).get(VIEW_COOKIE)?.value);
  const items = navFor(view);
  return (
    <div className="min-h-screen md:flex">
      <aside className="border-b border-line bg-panel p-4 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-r md:border-b-0">
        <div className="mb-4 text-xl font-semibold tracking-tight text-cyan">Kyvra</div>
        <ViewToggle view={view} />
        <nav aria-label="Main">
          <p
            aria-hidden="true"
            className="hidden px-3 pb-1 font-mono text-xs tracking-wider text-dim uppercase md:block"
          >
            {view === 'human' ? 'Human' : 'Agent operations'}
          </p>
          <ul
            aria-label={view === 'human' ? 'Human' : 'Agent operations'}
            className="flex gap-2 overflow-x-auto md:flex-col md:gap-1 md:overflow-visible"
          >
            {items.map((item) => (
              <li key={item.href} className="shrink-0">
                <Link
                  href={item.href}
                  className="flex min-h-11 items-center gap-3 rounded-control px-3 text-muted hover:bg-panel2 hover:text-text"
                >
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </aside>
      <main className="flex-1 p-4 md:p-8">{children}</main>
    </div>
  );
}
