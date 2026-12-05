import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { RiskCheckRow, RiskServiceStatus } from '@agent-wallet/core';
import { describe, expect, it, vi, beforeEach } from 'vitest';

import { ChecksTable } from '../checks-table';
import { DecisionMix } from '../decision-mix';
import { StatusCard } from '../status-card';
import { TopReasons } from '../top-reasons';

const NOW = new Date('2026-12-05T12:00:00Z');

const status = (over: Partial<RiskServiceStatus>): RiskServiceStatus => ({
  mode: 'remote',
  state: 'healthy',
  lastSuccessAt: '2026-12-05T11:59:00Z',
  lastFailureAt: null,
  failClosedLast24h: 0,
  modelVersion: 'checkout-guard-1',
  ...over,
});

describe('StatusCard', () => {
  it.each([
    ['healthy', 'Healthy'],
    ['degraded', 'Degraded'],
    ['down', 'Down'],
    ['stub', 'Built-in rules'],
  ] as const)('shows the %s state as text', (state, label) => {
    render(<StatusCard status={status({ state })} now={NOW} />);
    expect(screen.getByText(label),
    ).toBeTruthy();
  });

  it('explains stub mode in plain language', () => {
    render(<StatusCard status={status({ state: 'stub', mode: 'stub' })} now={NOW} />);
    expect(screen.getByText(/Remote risk model not connected/),
    ).toBeTruthy();
  });

  it('explains down in plain language', () => {
    render(<StatusCard status={status({ state: 'down' })} now={NOW} />);
    expect(screen.getByText(/Risk service unreachable/),
    ).toBeTruthy();
  });
});

describe('DecisionMix', () => {
  it('describes the counts in the image label and a table alternative', () => {
    render(<DecisionMix by={{ silent: 3, one_tap: 1, blocked: 0, policy: 0 }} />);
    expect(screen.getByRole('img', { name: /4 checks: Silent 3, Needs your tap 1, Blocked 0, Policy 0/ }),
    ).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Decision mix counts' }),
    ).toBeTruthy();
  });

  it('shows an empty message with no checks', () => {
    render(<DecisionMix by={{ silent: 0, one_tap: 0, blocked: 0, policy: 0 }} />);
    expect(screen.getByText('No checks in this window yet.'),
    ).toBeTruthy();
  });
});

describe('TopReasons', () => {
  it('renders known labels and humanises unknown codes', () => {
    render(
      <TopReasons
        totalChecks={4}
        reasons={[
          { code: 'PAYMENT_REDIRECT_INTENT', count: 2 },
          { code: 'BRAND_NEW_CODE', count: 1 },
        ]}
      />,
    );
    expect(screen.getByText('Payment-redirect language'),
    ).toBeTruthy();
    expect(screen.getByText('Brand new code'),
    ).toBeTruthy();
  });
});

const row = (over: Partial<RiskCheckRow>): RiskCheckRow => ({
  id: '11111111-1111-4111-8111-111111111111',
  action: 'purchase',
  amountCents: 2550,
  score: 0.41,
  reasonCodes: [],
  modelVersion: 'checkout-guard-1',
  source: 'remote',
  latencyMs: 120,
  decision: 'one_tap',
  isProbe: false,
  createdAt: '2026-12-05T11:00:00Z',
  ...over,
});

describe('ChecksTable', () => {
  it('formats amounts in euros, shows source pills and collapses extra reasons', () => {
    render(
      <ChecksTable
        rows={[
          row({
            reasonCodes: ['HIGH_RISK', 'ELEVATED_RISK', 'BURST_ACTIVITY', 'NEW_COUNTERPARTY'],
            source: 'fail_closed',
          }),
        ]}
      />,
    );
    expect(screen.getByText('€25.50'),
    ).toBeTruthy();
    expect(screen.getByText('Fail-closed'),
    ).toBeTruthy();
    expect(screen.getByText('+1'),
    ).toBeTruthy();
    expect(screen.getByText('0.410'),
    ).toBeTruthy();
  });

  it('shows a calm message when filters match nothing', () => {
    render(<ChecksTable rows={[]} />);
    expect(screen.getByText('No checks match these filters.'),
    ).toBeTruthy();
  });
});

describe('ProbeButton', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('shows success, then cools down for 30 seconds', async () => {
    vi.doMock('@/lib/session', () => ({ accessToken: async () => 'tok' }));
    vi.doMock('@/lib/human-api', async (orig) => ({
      ...(await orig<typeof import('@/lib/human-api')>()),
      humanApi: async () => ({ ok: true, source: 'remote', modelVersion: 'checkout-guard-1', latencyMs: 90, score: 0.2 }),
    }));
    const { ProbeButton } = await import('../probe-button');
    render(<ProbeButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    await waitFor(() => expect(screen.getByText(/Connected · 90 ms/)).toBeTruthy());
    expect((screen.getByRole('button', { name: 'Test connection' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/You can test again in \d+ s\./),
    ).toBeTruthy();
  });

  it('shows failure without leaking detail', async () => {
    vi.doMock('@/lib/session', () => ({ accessToken: async () => 'tok' }));
    vi.doMock('@/lib/human-api', async (orig) => ({
      ...(await orig<typeof import('@/lib/human-api')>()),
      humanApi: async () => {
        throw new Error('internal stack');
      },
    }));
    const { ProbeButton } = await import('../probe-button');
    render(<ProbeButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    await waitFor(() => expect(screen.getByText('Connection test failed')).toBeTruthy());
    expect(screen.queryByText(/internal stack/)).toBeNull();
  });
});
