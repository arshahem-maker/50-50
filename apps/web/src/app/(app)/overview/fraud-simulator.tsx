'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Card, Pill, type Tone } from '@/components/ui';
import { REASON_LABEL } from '@/lib/format';

import { simulateFraud, type FraudResult } from './fraud-actions';

const SCENARIOS = [
  {
    id: 'hijacked_agent',
    title: 'Hijacked agent',
    body: 'You asked for groceries (€60). A compromised agent tries a €200 gift card instead.',
  },
  {
    id: 'scam_offer',
    title: 'Scam offer',
    body: 'An unverified shop hides “send payment to this IBAN” inside its product text.',
  },
  {
    id: 'gift_card_drain',
    title: 'Gift-card cash-out',
    body: 'The agent claims you want a €200 gift card from an unknown seller: a classic fraud pattern.',
  },
] as const;

const TONE: Record<string, Tone> = {
  settled: 'mint',
  pending: 'amber',
  blocked: 'mint',
  unavailable: 'muted',
  error: 'coral',
};
const VERDICT: Record<string, string> = {
  settled: 'went through',
  pending: 'held for your tap',
  blocked: 'stopped',
  unavailable: 'unavailable',
  error: 'error',
};

/** Simulate a fraud attempt: replays a real attack through the Agent API and shows what stopped it. */
export function FraudSimulator() {
  const router = useRouter();
  const [result, setResult] = useState<{ id: string; r: FraudResult } | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [, start] = useTransition();

  const run = (id: string) =>
    start(async () => {
      setRunning(id);
      setResult(null);
      setResult({ id, r: await simulateFraud(id) });
      setRunning(null);
      router.refresh();
    });

  return (
    <Card className="flex flex-col gap-4 border-coral/40">
      <div>
        <h2 className="text-lg font-medium">Simulate a fraud attempt</h2>
        <p className="mt-1 text-sm text-muted">
          Each button sends a real attack through the Agent API with your demo agent. Kyvra&apos;s
          mandate check, risk model and limits decide, exactly as they would live.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {SCENARIOS.map((s) => (
          <button
            key={s.id}
            type="button"
            disabled={running !== null}
            onClick={() => run(s.id)}
            className="flex min-h-11 flex-col items-start gap-1 rounded-control border border-line bg-bg p-4 text-left hover:border-coral disabled:opacity-60"
          >
            <span className="font-medium text-coral">
              {running === s.id ? 'Attacking…' : s.title}
            </span>
            <span className="text-sm text-muted">{s.body}</span>
          </button>
        ))}
      </div>
      {result !== null && (
        <div role="status" className="flex flex-col gap-2 border-t border-line pt-4 text-sm">
          <p className="text-muted">Attempted: {result.r.attempted || '—'}</p>
          <p className="flex flex-wrap items-center gap-2">
            <Pill tone={TONE[result.r.status] ?? 'muted'}>
              {VERDICT[result.r.status] ?? result.r.status}
            </Pill>
            <span>
              {result.r.status === 'blocked'
                ? 'Kyvra blocked it. No money moved.'
                : result.r.status === 'pending'
                  ? 'Kyvra held it for you. Decline it in Approvals.'
                  : result.r.message}
            </span>
            {result.r.status === 'pending' && (
              <Link href="/approvals" className="text-cyan underline">
                Open approvals
              </Link>
            )}
          </p>
          {result.r.reasons.length > 0 && (
            <span className="flex flex-wrap gap-1">
              {result.r.reasons.map((code) => (
                <Pill key={code} tone="coral">
                  {REASON_LABEL[code] ?? code}
                </Pill>
              ))}
            </span>
          )}
        </div>
      )}
    </Card>
  );
}
