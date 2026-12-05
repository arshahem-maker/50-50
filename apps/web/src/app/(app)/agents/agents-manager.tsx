'use client';

import { useState, useTransition } from 'react';

import { Button, Card, Pill } from '@/components/ui';
import { accessToken } from '@/lib/session';
import { humanApi, HumanApiError } from '@/lib/human-api';
import type { AgentRow } from './page';

/** Create an agent and show its API key exactly once, with a copy button. Revoke removes its keys and mandates. */
export function AgentsManager({ initial }: { initial: AgentRow[] }) {
  const [agents, setAgents] = useState(initial);
  const [newKey, setNewKey] = useState<{ name: string; key: string } | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const create = () =>
    start(async () => {
      setError(null);
      try {
        const res = await humanApi<{ agentId: string; name: string; apiKey: string }>(
          await accessToken(),
          'POST',
          '/agents',
          { name },
        );
        setAgents((a) => [
          { id: res.agentId, name: res.name, status: 'active', last_seen_at: null },
          ...a,
        ]);
        setNewKey({ name: res.name, key: res.apiKey });
        setName('');
      } catch (err) {
        setError(err instanceof HumanApiError ? err.message : 'Could not create the agent');
      }
    });

  const revoke = (id: string) =>
    start(async () => {
      try {
        await humanApi(await accessToken(), 'POST', `/agents/${id}/revoke`, {});
        setAgents((a) => a.map((x) => (x.id === id ? { ...x, status: 'revoked' } : x)));
      } catch (err) {
        setError(err instanceof HumanApiError ? err.message : 'Could not revoke');
      }
    });

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <label className="flex flex-col gap-1 text-sm text-muted">
            Agent name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              required
              className="min-h-11 rounded-control border border-line bg-panel2 px-3 text-text"
            />
          </label>
          <Button type="submit" disabled={pending || name.trim() === ''}>
            Create agent
          </Button>
        </form>
        {error !== null && (
          <p role="alert" className="mt-2 text-sm text-coral">
            {error}
          </p>
        )}
      </Card>

      {newKey !== null && (
        <Card glow>
          <p className="text-sm text-muted">
            Copy this key for {newKey.name}. It will not be shown again.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <code className="break-all font-mono text-sm text-cyan">{newKey.key}</code>
            <Button variant="ghost" onClick={() => navigator.clipboard.writeText(newKey.key)}>
              Copy
            </Button>
            <Button variant="ghost" onClick={() => setNewKey(null)}>
              Done
            </Button>
          </div>
        </Card>
      )}

      <ul className="flex flex-col gap-3" aria-label="Agents">
        {agents.map((a) => (
          <li key={a.id}>
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">{a.name}</p>
                <p className="text-xs text-muted">
                  Last seen{' '}
                  {a.last_seen_at ? new Date(a.last_seen_at).toLocaleString('en-IE') : 'never'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Pill tone={a.status === 'active' ? 'mint' : 'coral'}>{a.status}</Pill>
                {a.status === 'active' && (
                  <Button variant="ghost" disabled={pending} onClick={() => revoke(a.id)}>
                    Revoke
                  </Button>
                )}
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
