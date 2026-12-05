'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';

import { Button, Pill, type Tone } from '@/components/ui';
import { REASON_LABEL } from '@/lib/format';

import { buyWithAgent, type BuyResult } from './actions';

const TONE: Record<BuyResult['status'], Tone> = {
  settled: 'mint',
  pending: 'amber',
  blocked: 'coral',
  unavailable: 'muted',
  error: 'coral',
};

/** "Buy with my agent": runs a real agent purchase and shows the platform's decision. */
export function BuyButton({ offerId }: { offerId: string }) {
  const [result, setResult] = useState<BuyResult | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="mt-3 flex flex-col gap-2">
      <Button
        variant="ghost"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setResult(await buyWithAgent(offerId));
          })
        }
      >
        {pending ? 'Your agent is buying…' : 'Buy with my agent'}
      </Button>
      {result !== null && (
        <div role="status" className="flex flex-col gap-1 text-sm">
          <span>
            <Pill tone={TONE[result.status]}>{result.status.replace('_', ' ')}</Pill>{' '}
            <span className="text-muted">{result.message}</span>
            {result.status === 'pending' && (
              <>
                {' '}
                <Link href="/approvals" className="text-cyan underline">
                  Open approvals
                </Link>
              </>
            )}
          </span>
          {result.reasons.length > 0 && (
            <span className="flex flex-wrap gap-1">
              {result.reasons.map((code) => (
                <Pill key={code} tone="muted">
                  {REASON_LABEL[code] ?? code}
                </Pill>
              ))}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
