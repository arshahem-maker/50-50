import {
  AgentWalletError,
  deriveServiceStatus,
  RISK_CHECK_DECISIONS,
  RISK_CHECK_SOURCES,
  summarizeChecks,
  type RiskCheckLike,
} from '@agent-wallet/core';
import { z } from 'zod';

import { optionalEnv } from './env.ts';
import { json } from './http.ts';
import { probeRequest, recordRiskCheck, toRiskCheckSource } from './risk-record.ts';
import { scoreRisk } from './risk-client.ts';

// deno-lint-ignore no-explicit-any
type Admin = any;

/** Minimum gap between two probes for the same user. */
export const PROBE_COOLDOWN_MS = 30_000;
const STATUS_SAMPLE = 200;
const SUMMARY_SAMPLE = 5000;

const DaysSchema = z.coerce.number().int().min(1).max(90).default(7);

const ChecksQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z\|[0-9a-f-]{36}$/i, 'Invalid cursor')
    .optional(),
  decision: z.enum(RISK_CHECK_DECISIONS).optional(),
  source: z.enum(RISK_CHECK_SOURCES).optional(),
});

interface DbRiskRow {
  id: string;
  action: 'purchase' | 'transfer' | 'topup';
  amount_cents: number;
  score: number;
  reason_codes: string[];
  model_version: string;
  source: 'remote' | 'stub' | 'fail_closed';
  latency_ms: number | null;
  decision: 'silent' | 'one_tap' | 'blocked' | 'policy';
  is_probe: boolean;
  created_at: string;
}

function toLike(r: DbRiskRow): RiskCheckLike {
  return {
    source: r.source,
    decision: r.decision,
    score: Number(r.score),
    latencyMs: r.latency_ms,
    reasonCodes: r.reason_codes ?? [],
    modelVersion: r.model_version,
    isProbe: r.is_probe,
    createdAt: r.created_at,
  };
}

function mode(): 'remote' | 'stub' {
  return optionalEnv('RISK_MODEL_URL') !== undefined ? 'remote' : 'stub';
}

function queryFrom(req: Request): URLSearchParams {
  return new URL(req.url).searchParams;
}

/** GET /risk/summary?days= */
export async function riskSummary(admin: Admin, userId: string, req: Request): Promise<Response> {
  const parsed = DaysSchema.safeParse(queryFrom(req).get('days') ?? undefined);
  if (!parsed.success) {
    throw new AgentWalletError('VALIDATION_FAILED', 'days must be an integer from 1 to 90');
  }
  const days = parsed.data;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await admin
    .from('risk_checks')
    .select('id, action, amount_cents, score, reason_codes, model_version, source, latency_ms, decision, is_probe, created_at')
    .eq('user_id', userId)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(SUMMARY_SAMPLE);
  if (error !== null) throw new Error(`risk summary: ${error.message}`);
  const rows = ((data ?? []) as DbRiskRow[]).map(toLike);
  return json(summarizeChecks(rows, days));
}

/** GET /risk/checks?limit=&cursor=&decision=&source= (probes are always excluded) */
export async function riskChecks(admin: Admin, userId: string, req: Request): Promise<Response> {
  const raw = Object.fromEntries(queryFrom(req).entries());
  const parsed = ChecksQuerySchema.safeParse(raw);
  if (!parsed.success) {
    throw new AgentWalletError('VALIDATION_FAILED', 'Invalid query', {
      issues: parsed.error.issues,
    });
  }
  const { limit, cursor, decision, source } = parsed.data;

  let query = admin
    .from('risk_checks')
    .select('id, action, amount_cents, score, reason_codes, model_version, source, latency_ms, decision, is_probe, created_at')
    .eq('user_id', userId)
    .eq('is_probe', false)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);
  if (decision !== undefined) query = query.eq('decision', decision);
  if (source !== undefined) query = query.eq('source', source);
  if (cursor !== undefined) {
    const [createdAt, id] = cursor.split('|');
    query = query.or(`created_at.lt.${createdAt},and(created_at.eq.${createdAt},id.lt.${id})`);
  }
  const { data, error } = await query;
  if (error !== null) throw new Error(`risk checks: ${error.message}`);

  const rows = (data ?? []) as DbRiskRow[];
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor = rows.length > limit && last !== undefined ? `${last.created_at}|${last.id}` : null;
  return json({
    items: page.map((r) => ({
      id: r.id,
      action: r.action,
      amountCents: Number(r.amount_cents),
      score: Number(r.score),
      reasonCodes: r.reason_codes ?? [],
      modelVersion: r.model_version,
      source: r.source,
      latencyMs: r.latency_ms,
      decision: r.decision,
      isProbe: r.is_probe,
      createdAt: r.created_at,
    })),
    nextCursor,
  });
}

/** GET /risk/status. Reports the mode only; the URL and token are never returned. */
export async function riskStatus(admin: Admin, userId: string): Promise<Response> {
  const { data, error } = await admin
    .from('risk_checks')
    .select('id, action, amount_cents, score, reason_codes, model_version, source, latency_ms, decision, is_probe, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(STATUS_SAMPLE);
  if (error !== null) throw new Error(`risk status: ${error.message}`);
  const rows = ((data ?? []) as DbRiskRow[]).map(toLike);
  return json(deriveServiceStatus(rows, new Date(), mode()));
}

/**
 * POST /risk/probe. One synthetic scoring request, recorded with is_probe = true. It does not influence any
 * tier, approval or ledger entry. Rate-limited per user by the most recent probe row.
 */
export async function riskProbe(admin: Admin, userId: string, now = Date.now()): Promise<Response> {
  const { data: last, error: lastErr } = await admin
    .from('risk_checks')
    .select('created_at')
    .eq('user_id', userId)
    .eq('is_probe', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastErr !== null) throw new Error(`probe lookup: ${lastErr.message}`);
  if (last !== null) {
    const waitMs = Date.parse(String(last.created_at)) + PROBE_COOLDOWN_MS - now;
    if (waitMs > 0) {
      throw new AgentWalletError('RATE_LIMITED', 'Wait before testing the connection again', {
        retryAfterSeconds: Math.ceil(waitMs / 1000),
      });
    }
  }

  const assessment = await scoreRisk(probeRequest(userId));
  await recordRiskCheck(admin, {
    userId,
    agentId: null,
    action: 'purchase',
    amountCents: 1000,
    assessment,
    decision: 'policy',
    isProbe: true,
  });
  return json({
    ok: assessment.source === 'remote',
    source: toRiskCheckSource(assessment.source),
    modelVersion: assessment.modelVersion,
    latencyMs: assessment.latencyMs,
    score: assessment.score,
  });
}
