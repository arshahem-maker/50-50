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
    | 'risk'
    | 'account'
    | 'settings';
}

/** Sidebar order matches design/v1. Human section (Account, Settings) is listed last. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Overview', icon: 'overview' },
  { href: '/transfers', label: 'Transfers', icon: 'transfers' },
  { href: '/marketplace', label: 'Marketplace', icon: 'market' },
  { href: '/ledger', label: 'Ledger', icon: 'ledger' },
  { href: '/agents', label: 'Agents', icon: 'agents' },
  { href: '/approvals', label: 'Approvals', icon: 'approvals' },
  { href: '/risk', label: 'Risk & autonomy', icon: 'risk' },
  { href: '/onboarding', label: 'Account', icon: 'account' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
];
