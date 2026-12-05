'use client';

import { useState, useTransition } from 'react';

import { Button, Card, Pill } from '@/components/ui';
import { eur } from '@/lib/format';
import { accessToken } from '@/lib/session';
import { humanApi, HumanApiError } from '@/lib/human-api';
import { toCents } from '@agent-wallet/core';

const CHIPS = ['5', '10', '25', '50'] as const;
const HANDLE = /^[a-z0-9._-]{3,30}$/;

/** Amount chips, handle, memo, live request preview in mono, and Send or Dry run. */
export function TransferForm() {
  const [amount, setAmount] = useState('25');
  const [handle, setHandle] = useState('');
  const [memo, setMemo] = useState('');
  const [result, setResult] = useState<{ kind: 'ok' | 'dry' | 'err'; text: string } | null>(null);
  const [pending, start] = useTransition();

  let cents: number | null = null;
  try {
    cents = toCents(amount);
  } catch {
    cents = null;
  }
  const validHandle = HANDLE.test(handle);
  const canSend = cents !== null && cents > 0 && validHandle && !pending;

  const preview = JSON.stringify(
    { toHandle: handle || '…', amountCents: cents ?? 0, memo },
    null,
    2,
  );

  const send = (dryRun: boolean) =>
    start(async () => {
      setResult(null);
      if (dryRun) {
        setResult({
          kind: 'dry',
          text: 'Dry run: nothing was sent. The request above is what would be submitted.',
        });
        return;
      }
      try {
        await humanApi(
          await accessToken(),
          'POST',
          '/transfers',
          { toHandle: handle, amountCents: cents, memo },
          {
            'Idempotency-Key': crypto.randomUUID(),
          },
        );
        setResult({ kind: 'ok', text: `Sent ${eur(cents ?? 0)} to @${handle}.` });
        setHandle('');
        setMemo('');
      } catch (err) {
        setResult({
          kind: 'err',
          text: err instanceof HumanApiError ? err.message : 'Transfer failed',
        });
      }
    });

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <fieldset className="flex flex-col gap-4">
          <legend className="text-sm text-muted">Amount</legend>
          <div className="flex flex-wrap gap-2">
            {CHIPS.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={amount === c}
                onClick={() => setAmount(c)}
                className={`min-h-11 rounded-pill border px-4 font-mono ${amount === c ? 'border-cyan text-cyan' : 'border-line text-muted'}`}
              >
                €{c}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1 text-sm text-muted">
            Amount in euros
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="min-h-11 rounded-control border border-line bg-panel2 px-3 text-text"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted">
            To (handle)
            <input
              value={handle}
              onChange={(e) => setHandle(e.target.value.trim().toLowerCase())}
              aria-invalid={handle !== '' && !validHandle}
              className="min-h-11 rounded-control border border-line bg-panel2 px-3 text-text"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted">
            Memo
            <input
              value={memo}
              maxLength={140}
              onChange={(e) => setMemo(e.target.value)}
              className="min-h-11 rounded-control border border-line bg-panel2 px-3 text-text"
            />
          </label>
          <div className="flex flex-wrap gap-3">
            <Button disabled={!canSend} onClick={() => send(false)}>
              Send
            </Button>
            <Button variant="ghost" disabled={cents === null} onClick={() => send(true)}>
              Dry run
            </Button>
          </div>
          {result !== null && (
            <p role="status" className={result.kind === 'err' ? 'text-coral' : 'text-muted'}>
              {result.text}
            </p>
          )}
        </fieldset>
      </Card>
      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium">Request preview</h2>
          <Pill tone={cents !== null && cents > 0 ? 'mint' : 'muted'}>
            {cents !== null ? eur(cents) : 'invalid'}
          </Pill>
        </div>
        <pre
          className="mt-3 overflow-x-auto rounded-control bg-bg p-3 font-mono text-sm text-cyan"
          aria-label="Request preview"
        >
          {preview}
        </pre>
      </Card>
    </div>
  );
}
