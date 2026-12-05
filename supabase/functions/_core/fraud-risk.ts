import { z } from 'zod';

/** Where a risk score came from. `fail_closed` means the remote model was unavailable and the floor applied. */
export const RISK_CHECK_SOURCES = ['remote', 'stub', 'fail_closed'] as const;
export type RiskCheckSource = (typeof RISK_CHECK_SOURCES)[number];

export const RISK_CHECK_DECISIONS = ['silent', 'one_tap', 'blocked', 'policy'] as const;
export type RiskCheckDecision = (typeof RISK_CHECK_DECISIONS)[number];

export const RISK_CHECK_ACTIONS = ['purchase', 'transfer', 'topup'] as const;

/** Thresholds for the service-status rules. Named so the UI and tests read the same numbers. */
export const STATUS_THRESHOLDS = {
  /** Look-back for "a remote check exists" when deciding stub mode. */
  remoteWindowMs: 24 * 60 * 60 * 1000,
  /** Consecutive fail-closed checks that mark the service down. */
  downStreak: 3,
  /** Maximum age of the last success before failures mean down. */
  staleSuccessMs: 15 * 60 * 1000,
  /** Recent checks inspected for the degraded rule. */
  recentWindow: 10,
  /** p95 latency above this marks the service degraded. */
  degradedP95Ms: 1000,
} as const;

export const SUMMARY_TOP_REASONS = 8;

/** One audit row as the API returns it (camelCase). */
export const RiskCheckRowSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(RISK_CHECK_ACTIONS),
  amountCents: z.number().int().nonnegative(),
  score: z.number().min(0).max(1),
  reasonCodes: z.array(z.string().max(64)).max(20),
  modelVersion: z.string().min(1).max(64),
  source: z.enum(RISK_CHECK_SOURCES),
  latencyMs: z.number().int().nonnegative().nullable(),
  decision: z.enum(RISK_CHECK_DECISIONS),
  isProbe: z.boolean(),
  createdAt: z.string(),
});
export type RiskCheckRow = z.infer<typeof RiskCheckRowSchema>;

export interface RiskSummary {
  windowDays: number;
  totalChecks: number;
  bySource: Record<RiskCheckSource, number>;
  byDecision: Record<RiskCheckDecision, number>;
  failClosedCount: number;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  avgScore: number | null;
  topReasons: { code: string; count: number }[];
  latestModelVersion: string | null;
}

export type RiskServiceState = 'healthy' | 'degraded' | 'down' | 'stub';

export interface RiskServiceStatus {
  mode: 'remote' | 'stub';
  state: RiskServiceState;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  failClosedLast24h: number;
  modelVersion: string | null;
}

/** The fields the pure functions need. Rows from the database map onto this. */
export interface RiskCheckLike {
  source: RiskCheckSource;
  decision: RiskCheckDecision;
  score: number;
  latencyMs: number | null;
  reasonCodes: readonly string[];
  modelVersion: string;
  isProbe: boolean;
  createdAt: string;
}

function nearestRankP95(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil(0.95 * sorted.length);
  return sorted[Math.max(0, rank - 1)] ?? null;
}

const round = (n: number, digits: number) => Number(n.toFixed(digits));

/** Summarises audit rows for a window. Probes are excluded: they never count as real activity. */
export function summarizeChecks(rows: readonly RiskCheckLike[], windowDays: number): RiskSummary {
  const real = rows
    .filter((r) => !r.isProbe)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const bySource: Record<RiskCheckSource, number> = { remote: 0, stub: 0, fail_closed: 0 };
  const byDecision: Record<RiskCheckDecision, number> = { silent: 0, one_tap: 0, blocked: 0, policy: 0 };
  const reasonCounts = new Map<string, number>();
  const latencies: number[] = [];
  let scoreSum = 0;

  for (const row of real) {
    bySource[row.source] += 1;
    byDecision[row.decision] += 1;
    scoreSum += row.score;
    if (row.latencyMs !== null) latencies.push(row.latencyMs);
    // Count each reason once per check, even if a check lists it twice.
    for (const code of new Set(row.reasonCodes)) {
      reasonCounts.set(code, (reasonCounts.get(code) ?? 0) + 1);
    }
  }

  const topReasons = [...reasonCounts.entries()]
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code))
    .slice(0, SUMMARY_TOP_REASONS);

  const avgLatency =
    latencies.length === 0 ? null : round(latencies.reduce((s, n) => s + n, 0) / latencies.length, 0);

  return {
    windowDays,
    totalChecks: real.length,
    bySource,
    byDecision,
    failClosedCount: bySource.fail_closed,
    avgLatencyMs: avgLatency,
    p95LatencyMs: nearestRankP95(latencies),
    avgScore: real.length === 0 ? null : round(scoreSum / real.length, 3),
    topReasons,
    latestModelVersion: real[0]?.modelVersion ?? null,
  };
}

/**
 * Derives the service status from recent audit rows. Rules, in order:
 *  - stub: the newest real check came from the stub and no remote check exists in the last 24 h.
 *  - down: the newest `downStreak` real checks all failed closed, or failures exist and the last success is stale.
 *  - degraded: any of the newest `recentWindow` checks failed closed, or p95 latency is above the threshold.
 *  - healthy: otherwise. No rows at all is reported as `stub` in stub mode, and `degraded` otherwise, because
 *    there is no evidence the remote model works.
 */
export function deriveServiceStatus(
  rows: readonly RiskCheckLike[],
  now: Date,
  mode: 'remote' | 'stub',
): RiskServiceStatus {
  const real = rows
    .filter((r) => !r.isProbe)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const nowMs = now.getTime();
  const within = (ms: number, windowMs: number) => nowMs - ms <= windowMs;

  const lastSuccess = real.find((r) => r.source === 'remote');
  const lastFailure = real.find((r) => r.source === 'fail_closed');
  const failClosedLast24h = real.filter(
    (r) => r.source === 'fail_closed' && within(Date.parse(r.createdAt), STATUS_THRESHOLDS.remoteWindowMs),
  ).length;
  const modelVersion = real[0]?.modelVersion ?? null;
  const base = {
    mode,
    lastSuccessAt: lastSuccess?.createdAt ?? null,
    lastFailureAt: lastFailure?.createdAt ?? null,
    failClosedLast24h,
    modelVersion,
  };

  if (real.length === 0) {
    return { ...base, state: mode === 'stub' ? 'stub' : 'degraded' };
  }

  const remoteRecent = real.some(
    (r) => r.source === 'remote' && within(Date.parse(r.createdAt), STATUS_THRESHOLDS.remoteWindowMs),
  );
  if (real[0]?.source === 'stub' && !remoteRecent) {
    return { ...base, state: 'stub' };
  }

  const newest = real.slice(0, STATUS_THRESHOLDS.downStreak);
  const failedStreak =
    newest.length === STATUS_THRESHOLDS.downStreak && newest.every((r) => r.source === 'fail_closed');
  const staleSuccess =
    lastFailure !== undefined &&
    (lastSuccess === undefined ||
      !within(Date.parse(lastSuccess.createdAt), STATUS_THRESHOLDS.staleSuccessMs));
  if (failedStreak || staleSuccess) {
    return { ...base, state: 'down' };
  }

  const recent = real.slice(0, STATUS_THRESHOLDS.recentWindow);
  const anyRecentFailure = recent.some((r) => r.source === 'fail_closed');
  const p95 = nearestRankP95(
    real.map((r) => r.latencyMs).filter((v): v is number => v !== null),
  );
  if (anyRecentFailure || (p95 !== null && p95 > STATUS_THRESHOLDS.degradedP95Ms)) {
    return { ...base, state: 'degraded' };
  }

  return { ...base, state: 'healthy' };
}
