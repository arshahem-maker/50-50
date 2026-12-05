import {
  type RiskRequest,
  RiskResponseSchema,
  rulesStubScore,
  THRESHOLDS,
  type RiskStubResult,
} from '@agent-wallet/core';

import { log } from './logger.ts';
import { optionalEnv } from './env.ts';

export const RISK_TIMEOUT_MS = 1500;

export interface RiskAssessment extends RiskStubResult {
  /** `fallback` is the fail-closed path. It is recorded as `fail_closed` (see risk-record.ts). */
  source: 'stub' | 'remote' | 'fallback';
  /** Wall-clock time spent in the scoring call, in milliseconds. */
  latencyMs: number;
}

/**
 * Scores an action. Remote model if RISK_MODEL_URL is set; otherwise the rules stub.
 * Fail closed (ADR 0006): if the remote call errors, times out or returns an invalid body, the score is
 * raised to at least the one-tap threshold and RISK_SERVICE_UNAVAILABLE is added. Nothing is silently allowed on error.
 */
export async function scoreRisk(
  request: RiskRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<RiskAssessment> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  const url = optionalEnv('RISK_MODEL_URL');
  if (url === undefined) {
    return { ...rulesStubScore(request), source: 'stub', latencyMs: elapsed() };
  }

  try {
    const token = optionalEnv('RISK_MODEL_TOKEN') ?? '';
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(RISK_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`risk model responded ${res.status}`);
    }
    const parsed = RiskResponseSchema.parse(await res.json());
    return {
      score: parsed.score,
      reasons: parsed.reasons,
      modelVersion: parsed.modelVersion,
      source: 'remote',
      latencyMs: elapsed(),
    };
  } catch (err) {
    log('warn', 'risk.fallback', { reason: err instanceof Error ? err.message : String(err) });
    const stub = rulesStubScore(request);
    const reasons = [...new Set([...stub.reasons, 'RISK_SERVICE_UNAVAILABLE'])];
    return {
      score: Math.max(stub.score, THRESHOLDS.riskOneTap),
      reasons,
      modelVersion: 'fail-closed',
      source: 'fallback',
      latencyMs: elapsed(),
    };
  }
}
