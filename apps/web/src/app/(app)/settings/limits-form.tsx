'use client';

import { useState, useTransition } from 'react';

import { Button } from '@/components/ui';
import { accessToken } from '@/lib/session';
import { humanApi, HumanApiError } from '@/lib/human-api';
import { EuroInputSchemaValue } from '@/lib/euro';

/** Daily cap and silent cap. Amounts are entered in euros and sent as integer cents. */
export function LimitsForm({
  dailyCapCents,
  silentCapCents,
}: {
  dailyCapCents: number;
  silentCapCents: number;
}) {
  const [daily, setDaily] = useState((dailyCapCents / 100).toFixed(2));
  const [silent, setSilent] = useState((silentCapCents / 100).toFixed(2));
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      setMessage(null);
      try {
        const dailyCents = EuroInputSchemaValue(daily);
        const silentCents = EuroInputSchemaValue(silent);
        await humanApi(await accessToken(), 'PUT', '/policy', {
          dailyCapCents: dailyCents,
          silentCapCents: silentCents,
        });
        setMessage('Saved');
      } catch (err) {
        setMessage(
          err instanceof HumanApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Could not save',
        );
      }
    });

  return (
    <form
      className="mt-4 flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label className="flex flex-col gap-1 text-sm text-muted">
        Daily cap (€)
        <input
          inputMode="decimal"
          value={daily}
          onChange={(e) => setDaily(e.target.value)}
          className="min-h-11 rounded-control border border-line bg-panel2 px-3 text-text"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted">
        Silent limit (€)
        <input
          inputMode="decimal"
          value={silent}
          onChange={(e) => setSilent(e.target.value)}
          className="min-h-11 rounded-control border border-line bg-panel2 px-3 text-text"
        />
      </label>
      <Button type="submit" disabled={pending}>
        Save limits
      </Button>
      {message !== null && (
        <p role="status" className="text-sm text-muted">
          {message}
        </p>
      )}
    </form>
  );
}
