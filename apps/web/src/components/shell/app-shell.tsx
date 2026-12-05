import Link from 'next/link';

import { Icon } from '@/components/ui';

import { NAV_GROUPS } from './nav';

/**
 * App shell: sidebar on desktop, top bar that wraps below 900px (MASTER §3.9).
 * The sidebar collapses to a horizontal scroller on narrow screens.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen md:flex">
      <aside className="border-b border-line bg-panel p-4 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-r md:border-b-0">
        <div className="mb-4 text-xl font-semibold tracking-tight text-cyan">Kyvra</div>
        <nav aria-label="Main">
          <div className="flex gap-4 overflow-x-auto md:flex-col md:gap-6 md:overflow-visible">
            {NAV_GROUPS.map((group) => (
              <div key={group.label} className="flex shrink-0 gap-2 md:flex-col md:gap-1">
                <p
                  aria-hidden="true"
                  className="hidden px-3 pt-1 font-mono text-xs tracking-wider text-dim uppercase md:block"
                >
                  {group.label}
                </p>
                <ul aria-label={group.label} className="flex gap-2 md:flex-col">
                  {group.items.map((item) => (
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
              </div>
            ))}
          </div>
        </nav>
      </aside>
      <main className="flex-1 p-4 md:p-8">{children}</main>
    </div>
  );
}
