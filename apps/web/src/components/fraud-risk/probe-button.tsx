'use client';

import { useEffect, useState } from 'react';

import { Button, Pill } from '@/components/ui';
import { humanApi, HumanApiError } from '@/lib/human-api';
import { accessToken } from '@/lib/session';

const COOLDOWN_MS = 30_000;

interface ProbeResult {
  ok: boolean;
  source: string;
  modelVersion: string;
  latencyMs: number;
  score: number;
}

type State =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; result: ProbeResult }
  | { kind: 'error'; message: string };

/** Runs one synthetic check through the Human API. The browser never contacts the model service. */
export function ProbeButton() {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (cooldownUntil === null) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [cooldownUntil]);

  const remaining = cooldownUntil === null ? 0 : Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
  const cooling = remaining > 0;
  const busy = state.kind === 'loading';

  async function run() {
    setState({ kind: 'loading' });
    setCooldownUntil(Date.now() + COOLDOWN_MS);
    setNow(Date.now());
    try {
      const token = await accessToken();
      if (token === null) throw new HumanApiError('UNAUTHORIZED', 'Sign in to test the connection', 401);
      const result = await humanApi<ProbeResult>(token, 'POST', '/risk/probe');
      setState({ kind: 'done', result });
    } catch (err) {
      const message =
        err instanceof HumanApiError && err.code === 'RATE_LIMITED'
          ? 'Wait before testing again'
          : 'Connection test failed';
      setState({ kind: 'error', message });
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={run} disabled={busy || cooling} aria-describedby="probe-help">
          {busy ? 'Testing…' : 'Test connection'}
        </Button>
        <p id="probe-help" className="text-sm text-muted">
          {cooling ? `You can test again in ${remaining} s.` : 'Runs one harmless check. Nothing moves.'}
        </p>
      </div>
      <div aria-live="polite" className="text-sm">
        {state.kind === 'done' && state.result.ok && (
          <Pill tone="mint">
            Connected · {state.result.latencyMs} ms · {state.result.modelVersion}
          </Pill>
        )}
        {state.kind === 'done' && !state.result.ok && (
          <Pill tone="coral">
            Fell back to a closed check · {state.result.latencyMs} ms
          </Pill>
        )}
        {state.kind === 'error' && <Pill tone="coral">{state.message}</Pill>}
      </div>
    </div>
  );
}
