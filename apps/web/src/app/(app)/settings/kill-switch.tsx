'use client';

import { useRef, useState, useTransition } from 'react';

import { Button, Card, Pill } from '@/components/ui';
import { accessToken } from '@/lib/session';
import { humanApi, HumanApiError } from '@/lib/human-api';

/** Pause all agents. Uses a native <dialog> with focus trapped by the browser, and confirms before acting. */
export function KillSwitch({ paused }: { paused: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isPaused, setPaused] = useState(paused);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const pause = () =>
    start(async () => {
      setError(null);
      try {
        await humanApi(await accessToken(), 'POST', '/kill-switch', { revokeKeys: false });
        setPaused(true);
        dialog.current?.close();
      } catch (err) {
        setError(err instanceof HumanApiError ? err.message : 'Could not pause agents');
      }
    });

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">Kill switch</h2>
          <p className="text-sm text-muted">
            Stops every agent from spending and revokes active mandates.
          </p>
        </div>
        {isPaused ? (
          <Pill tone="coral">agents paused</Pill>
        ) : (
          <Button variant="danger" onClick={() => dialog.current?.showModal()}>
            Pause all agents
          </Button>
        )}
      </div>
      {error !== null && (
        <p role="alert" className="mt-2 text-sm text-coral">
          {error}
        </p>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="ks-title"
        className="rounded-card border border-line bg-panel2 p-6 text-text backdrop:bg-bg/70"
      >
        <h3 id="ks-title" className="text-lg font-medium">
          Pause all agents?
        </h3>
        <p className="mt-2 text-sm text-muted">
          No agent will be able to buy or send money until you resume. This cannot be undone from
          here.
        </p>
        <div className="mt-4 flex justify-end gap-3">
          <Button variant="ghost" onClick={() => dialog.current?.close()}>
            Cancel
          </Button>
          <Button variant="danger" disabled={pending} onClick={pause}>
            Yes, pause
          </Button>
        </div>
      </dialog>
    </Card>
  );
}
