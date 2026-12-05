export interface NavItem {
  href: string;
  label: string;
  icon:
    | 'overview'
    | 'transfers'
    | 'market'
    | 'ledger'
    | 'agents'
    | 'approvals'
    | 'account'
    | 'settings'
    | 'risk'
    | 'fraud';
}

export interface NavGroup {
  label: string;
  items: readonly NavItem[];
}

/** Sidebar groups. Agent operations first; the Human group holds what a person decides and configures. */
export const NAV_GROUPS: readonly NavGroup[] = [
  {
    label: 'Agent operations',
    items: [
      { href: '/overview', label: 'Overview', icon: 'overview' },
      { href: '/transfers', label: 'Transfers', icon: 'transfers' },
      { href: '/marketplace', label: 'Marketplace', icon: 'market' },
      { href: '/ledger', label: 'Ledger', icon: 'ledger' },
      { href: '/agents', label: 'Agents', icon: 'agents' },
    ],
  },
  {
    label: 'Human',
    items: [
      { href: '/approvals', label: 'Approvals', icon: 'approvals' },
      { href: '/fraud-risk', label: 'Fraud & Risk', icon: 'fraud' },
      { href: '/risk', label: 'Risk & autonomy', icon: 'risk' },
      { href: '/onboarding', label: 'Account', icon: 'account' },
      { href: '/settings', label: 'Settings', icon: 'settings' },
    ],
  },
];

/** Flat list in sidebar order, for code that does not need the groups. */
export const NAV_ITEMS: readonly NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** The console has two views: what agents do, and what the human decides (ADR 0012). */
export type AppView = 'agent' | 'human';
export const VIEW_COOKIE = 'kyvra_view';

export function parseView(raw: string | undefined): AppView {
  return raw === 'human' ? 'human' : 'agent';
}

const OVERVIEW: NavItem = { href: '/overview', label: 'Overview', icon: 'overview' };
const LEDGER: NavItem = { href: '/ledger', label: 'Ledger', icon: 'ledger' };

/** Sidebar items for one view. Overview and Ledger appear in both. */
export function navFor(view: AppView): readonly NavItem[] {
  const human = NAV_GROUPS.find((g) => g.label === 'Human')?.items ?? [];
  const agent = NAV_GROUPS.find((g) => g.label === 'Agent operations')?.items ?? [];
  return view === 'human' ? [OVERVIEW, ...human, LEDGER] : agent;
}
