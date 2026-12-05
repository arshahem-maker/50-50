import type { RiskCheckDecision, RiskCheckSource } from '@agent-wallet/core';

import { log } from './logger.ts';
import type { RiskAssessment } from './risk-client.ts';

// deno-lint-ignore no-explicit-any
type Admin = any;

/** Recording must never delay a payment for long. After this, the write continues in the background. */
export const RECORD_WAIT_MS = 250;

/** Placeholder agent for synthetic probes, which are not tied to a real agent. */
export const PROBE_AGENT_ID = '00000000-0000-4000-8000-000000000000';

/** Maps the client's internal source name to the audit vocabulary. */
export function toRiskCheckSource(source: RiskAssessment['source']): RiskCheckSource {
  return source === 'fallback' ? 'fail_closed' : source;
}

export interface RiskRecordInput {
  userId: string;
  agentId: string | null;
  action: 'purchase' | 'transfer' | 'topup';
  amountCents: number;
  merchantId?: string | null;
  counterpartyUserId?: string | null;
  assessment: RiskAssessment;
  decision: RiskCheckDecision;
  isProbe?: boolean;
  ledgerEntryId?: string | null;
  approvalId?: string | null;
}

/**
 * Writes one risk_checks row through the service-role function. Best effort by design: any failure is
 * logged and swallowed, so a recording problem can never change the payment outcome.
 */
export async function recordRiskCheck(admin: Admin, input: RiskRecordInput): Promise<void> {
  try {
    const write = Promise.resolve(
      admin.rpc('record_risk_check', {
        p_user: input.userId,
        p_agent: input.agentId,
        p_action: input.action,
        p_amount: input.amountCents,
        p_merchant: input.merchantId ?? null,
        p_counterparty: input.counterpartyUserId ?? null,
        p_score: input.assessment.score,
        p_reasons: input.assessment.reasons,
        p_model_version: input.assessment.modelVersion,
        p_source: toRiskCheckSource(input.assessment.source),
        p_latency_ms: input.assessment.latencyMs,
        p_decision: input.decision,
        p_is_probe: input.isProbe ?? false,
        p_ledger_entry: input.ledgerEntryId ?? null,
        p_approval: input.approvalId ?? null,
      }),
    ).then(
      (res: { error: { message: string } | null }) => {
        if (res.error !== null) log('error', 'risk.record_failed', { message: res.error.message });
      },
      (err: unknown) =>
        log('error', 'risk.record_failed', { message: err instanceof Error ? err.message : String(err) }),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, RECORD_WAIT_MS);
    });
    await Promise.race([write, timeout]);
    clearTimeout(timer);
  } catch (err) {
    log('error', 'risk.record_failed', { message: err instanceof Error ? err.message : String(err) });
  }
}

/** The fixed synthetic request for POST /risk/probe. Neutral history, so the score reflects the model only. */
export function probeRequest(userId: string) {
  return {
    userId,
    agentId: PROBE_AGENT_ID,
    action: 'purchase' as const,
    amountCents: 1000,
    currency: 'EUR' as const,
    intentText: 'connectivity probe',
    recent: { count24h: 0, sum24hCents: 0, avgTicketCents: 0, count10min: 0 },
  };
}
