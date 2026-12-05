import type { RiskServiceStatus } from '@agent-wallet/core';

import { Card, Pill } from '@/components/ui';
import { STATE_VIEW, relativeTime } from '@/lib/fraud-risk-view';

/** Service status with text and colour. Stub and down get a plain-language note, never colour alone. */
export function StatusCard({ status, now }: { status: RiskServiceStatus; now: Date }) {
  const view = STATE_VIEW[status.state];
  return (
    <Card className="flex flex-col gap-3" aria-labelledby="risk-status-heading">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="risk-status-heading" className="text-lg font-medium">
          Risk service
        </h2>
        <Pill tone={view.tone}>{view.label}</Pill>
      </div>
      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted">Mode</dt>
          <dd>{status.mode === 'remote' ? 'Remote model' : 'Built-in rules (stub)'}</dd>
        </div>
        <div>
          <dt className="text-muted">Model version</dt>
          <dd className="font-mono">{status.modelVersion ?? 'none yet'}</dd>
        </div>
        <div>
          <dt className="text-muted">Last successful check</dt>
          <dd>{relativeTime(status.lastSuccessAt, now)}</dd>
        </div>
        <div>
          <dt className="text-muted">Fail-closed events, last 24 h</dt>
          <dd className="font-mono">{status.failClosedLast24h}</dd>
        </div>
      </dl>
      {status.state === 'stub' && (
        <p className="text-sm text-violet">
          Remote risk model not connected. Built-in rules are scoring your activity.
        </p>
      )}
      {status.state === 'down' && (
        <p className="text-sm text-coral">
          Risk service unreachable. Anything above your silent limit needs your tap.
        </p>
      )}
    </Card>
  );
}
