import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ApprovalCard } from '@/components/approval-card';

vi.mock('@/lib/session', () => ({ accessToken: () => Promise.resolve('tok') }));
const humanApi = vi.fn(() => Promise.resolve({ ok: true }));
vi.mock('@/lib/human-api', () => ({
  humanApi: (...args: unknown[]) => humanApi(...(args as [])),
  HumanApiError: class extends Error {},
}));

const approval = {
  id: 'ap-1',
  action: { type: 'transfer' as const, amountCents: 6000, toHandle: 'maya.r', memo: 'rent share' },
  reason_codes: ['ABOVE_SILENT_LIMIT'],
  risk_score: 0.1,
  expires_at: new Date(Date.now() + 600_000).toISOString(),
};

describe('ApprovalCard', () => {
  it('shows the amount, the recipient, the reason in plain words, and a live countdown', () => {
    render(<ApprovalCard approval={approval} onDone={() => {}} />);
    expect(screen.getByText('Send to @maya.r')).toBeTruthy();
    expect(screen.getByText('€60.00')).toBeTruthy();
    expect(screen.getByText('Above silent limit')).toBeTruthy();
    expect(screen.getByText(/Expires in \d+:\d{2}/)).toBeTruthy();
  });

  it('approves through the Human API and reports it done', async () => {
    const onDone = vi.fn();
    render(<ApprovalCard approval={approval} onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('ap-1'));
    expect(humanApi).toHaveBeenCalledWith('tok', 'POST', '/approvals/ap-1/decide', {
      decision: 'approve',
    });
  });

  it('disables approve once the window has expired', () => {
    render(
      <ApprovalCard
        approval={{ ...approval, expires_at: new Date(Date.now() - 1000).toISOString() }}
        onDone={() => {}}
      />,
    );
    expect((screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
});
