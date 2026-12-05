import { describe, expect, it } from 'vitest';

import { deriveServiceStatus, summarizeChecks, type RiskCheckLike } from './fraud-risk.ts';

const NOW = new Date('2026-12-05T12:00:00.000Z');
const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000).toISOString();

function row(over: Partial<RiskCheckLike> & { minutesAgo: number }): RiskCheckLike {
  const { minutesAgo, ...rest } = over;
  return {
    source: 'remote',
    decision: 'silent',
    score: 0.1,
    latencyMs: 120,
    reasonCodes: [],
    modelVersion: 'checkout-guard-1',
    isProbe: false,
    createdAt: at(minutesAgo),
    ...rest,
  };
}

describe('summarizeChecks', () => {
  it('returns zeroed totals for no rows', () => {
    const s = summarizeChecks([], 7);
    expect(s.totalChecks).toBe(0);
    expect(s.avgLatencyMs).toBeNull();
    expect(s.p95LatencyMs).toBeNull();
    expect(s.avgScore).toBeNull();
    expect(s.latestModelVersion).toBeNull();
    expect(s.topReasons).toEqual([]);
  });

  it('excludes probes from every count', () => {
    const s = summarizeChecks([row({ minutesAgo: 1 }), row({ minutesAgo: 2, isProbe: true, source: 'fail_closed' })], 7);
    expect(s.totalChecks).toBe(1);
    expect(s.failClosedCount).toBe(0);
  });

  it('counts sources and decisions and computes averages', () => {
    const s = summarizeChecks(
      [
        row({ minutesAgo: 1, decision: 'silent', score: 0.1, latencyMs: 100 }),
        row({ minutesAgo: 2, decision: 'one_tap', score: 0.5, latencyMs: 300, source: 'fail_closed' }),
        row({ minutesAgo: 3, decision: 'blocked', score: 0.9, latencyMs: 200, source: 'stub' }),
      ],
      7,
    );
    expect(s.bySource).toEqual({ remote: 1, stub: 1, fail_closed: 1 });
    expect(s.byDecision).toEqual({ silent: 1, one_tap: 1, blocked: 1, policy: 0 });
    expect(s.failClosedCount).toBe(1);
    expect(s.avgLatencyMs).toBe(200);
    expect(s.avgScore).toBe(0.5);
  });

  it('p95 with a single row is that row', () => {
    expect(summarizeChecks([row({ minutesAgo: 1, latencyMs: 42 })], 7).p95LatencyMs).toBe(42);
  });

  it('p95 uses the nearest rank over sorted latencies', () => {
    const rows = Array.from({ length: 20 }, (_, i) => row({ minutesAgo: i + 1, latencyMs: (i + 1) * 10 }));
    expect(summarizeChecks(rows, 7).p95LatencyMs).toBe(190);
  });

  it('counts a reason once per check even when it is listed twice', () => {
    const s = summarizeChecks(
      [
        row({ minutesAgo: 1, reasonCodes: ['NEW_MERCHANT_FOR_USER', 'NEW_MERCHANT_FOR_USER'] }),
        row({ minutesAgo: 2, reasonCodes: ['NEW_MERCHANT_FOR_USER'] }),
      ],
      7,
    );
    expect(s.topReasons).toEqual([{ code: 'NEW_MERCHANT_FOR_USER', count: 2 }]);
  });

  it('caps top reasons at eight', () => {
    const codes = Array.from({ length: 12 }, (_, i) => `R${String(i)}`);
    const s = summarizeChecks([row({ minutesAgo: 1, reasonCodes: codes })], 7);
    expect(s.topReasons).toHaveLength(8);
  });

  it('reports the newest model version', () => {
    const s = summarizeChecks(
      [row({ minutesAgo: 30, modelVersion: 'old' }), row({ minutesAgo: 1, modelVersion: 'new' })],
      7,
    );
    expect(s.latestModelVersion).toBe('new');
  });
});

describe('deriveServiceStatus', () => {
  it('is stub in stub mode with no rows', () => {
    expect(deriveServiceStatus([], NOW, 'stub').state).toBe('stub');
  });

  it('is degraded with no rows in remote mode (no evidence the model works)', () => {
    expect(deriveServiceStatus([], NOW, 'remote').state).toBe('degraded');
  });

  it('is stub when the newest check is stub and no remote check exists in 24 h', () => {
    const rows = [row({ minutesAgo: 1, source: 'stub' }), row({ minutesAgo: 2, source: 'stub' })];
    expect(deriveServiceStatus(rows, NOW, 'stub').state).toBe('stub');
  });

  it('is down after three consecutive fail-closed checks', () => {
    const rows = [1, 2, 3].map((m) => row({ minutesAgo: m, source: 'fail_closed', modelVersion: 'fail-closed' }));
    expect(deriveServiceStatus(rows, NOW, 'remote').state).toBe('down');
  });

  it('is down when failures exist and the last success is stale', () => {
    const rows = [row({ minutesAgo: 1, source: 'fail_closed' }), row({ minutesAgo: 30, source: 'remote' })];
    expect(deriveServiceStatus(rows, NOW, 'remote').state).toBe('down');
  });

  it('is degraded when one of the recent checks failed closed but the last success is fresh', () => {
    const rows = [row({ minutesAgo: 1, source: 'fail_closed' }), row({ minutesAgo: 2, source: 'remote' })];
    expect(deriveServiceStatus(rows, NOW, 'remote').state).toBe('degraded');
  });

  it('is degraded when p95 latency exceeds the threshold', () => {
    const rows = Array.from({ length: 5 }, (_, i) => row({ minutesAgo: i + 1, latencyMs: 1500 }));
    expect(deriveServiceStatus(rows, NOW, 'remote').state).toBe('degraded');
  });

  it('is healthy with fresh successful checks and normal latency', () => {
    const rows = Array.from({ length: 5 }, (_, i) => row({ minutesAgo: i + 1, latencyMs: 200 }));
    const status = deriveServiceStatus(rows, NOW, 'remote');
    expect(status.state).toBe('healthy');
    expect(status.lastSuccessAt).toBe(at(1));
    expect(status.failClosedLast24h).toBe(0);
  });

  it('ignores probes when deriving state', () => {
    const rows = [
      row({ minutesAgo: 1, source: 'fail_closed', isProbe: true }),
      row({ minutesAgo: 2, source: 'fail_closed', isProbe: true }),
      row({ minutesAgo: 3, source: 'fail_closed', isProbe: true }),
      row({ minutesAgo: 4, source: 'remote' }),
    ];
    expect(deriveServiceStatus(rows, NOW, 'remote').state).toBe('healthy');
  });

  it('counts fail-closed events in the last 24 h only', () => {
    const rows = [
      row({ minutesAgo: 60, source: 'fail_closed' }),
      row({ minutesAgo: 60 * 30, source: 'fail_closed' }),
      row({ minutesAgo: 5, source: 'remote' }),
    ];
    expect(deriveServiceStatus(rows, NOW, 'remote').failClosedLast24h).toBe(1);
  });
});
