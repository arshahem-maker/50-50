import { describe, expect, it } from 'vitest';

import { navFor, parseView } from './nav';

describe('console views', () => {
  it('defaults to the agent view', () => {
    expect(parseView(undefined)).toBe('agent');
    expect(parseView('nonsense')).toBe('agent');
    expect(parseView('human')).toBe('human');
  });
  it('agent view shows agent pages only', () => {
    const hrefs = navFor('agent').map((i) => i.href);
    expect(hrefs).toContain('/marketplace');
    expect(hrefs).not.toContain('/approvals');
  });
  it('human view shows decisions and settings, not agent tools', () => {
    const hrefs = navFor('human').map((i) => i.href);
    expect(hrefs).toEqual(
      expect.arrayContaining(['/overview', '/approvals', '/risk', '/settings']),
    );
    expect(hrefs).not.toContain('/marketplace');
    expect(hrefs).not.toContain('/agents');
  });
});
