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
      { href: '/', label: 'Overview', icon: 'overview' },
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
