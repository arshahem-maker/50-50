'use client';

import { useEffect, useState, useTransition } from 'react';

import { Button, Card, Pill } from '@/components/ui';
import { accessToken } from '@/lib/session';
import { humanApi, HumanApiError } from '@/lib/human-api';
import { REASON_LABEL, eur } from '@/lib/format';

export interface ApprovalView {
  id: string;
  action: {
    type: 'purchase' | 'transfer';
    amountCents: number;
    merchantName?: string;
    toHandle?: string;
    memo?: string;
  };
  reason_codes: string[];
  risk_score: number | null;
  expires_at: string;
}

/** One pending approval: reasons, live countdown, approve or decline. Haptics and push land in Phase 8. */
export function ApprovalCard({
  approval,
  onDone,
}: {
  approval: ApprovalView;
  onDone: (id: string) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const remaining = Math.max(0, Math.floor((new Date(approval.expires_at).getTime() - now) / 1000));

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const decide = (decision: 'approve' | 'decline') =>
    start(async () => {
      setError(null);
      try {
        await humanApi(await accessToken(), 'POST', `/approvals/${approval.id}/decide`, {
          decision,
        });
        onDone(approval.id);
      } catch (err) {
        setError(err instanceof HumanApiError ? err.message : 'Could not record the decision');
      }
    });

  const title =
    approval.action.type === 'purchase'
      ? (approval.action.merchantName ?? 'Purchase')
      : `Send to @${approval.action.toHandle}`;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">{title}</h2>
          {approval.action.memo && <p className="text-sm text-muted">{approval.action.memo}</p>}
        </div>
        <p className="font-mono text-xl">{eur(approval.action.amountCents)}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {approval.reason_codes.map((code) => (
          <Pill key={code} tone="amber">
            {REASON_LABEL[code] ?? code}
          </Pill>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted" aria-live="polite">
        Expires in {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
      </p>
      {error !== null && (
        <p role="alert" className="mt-2 text-sm text-coral">
          {error}
        </p>
      )}
      <div className="mt-4 flex gap-3">
        <Button disabled={pending || remaining === 0} onClick={() => decide('approve')}>
          Approve
        </Button>
        <Button variant="ghost" disabled={pending} onClick={() => decide('decline')}>
          Decline
        </Button>
      </div>
    </Card>
  );
}
