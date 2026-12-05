import { publicConfig } from './config';

/**
 * Server-only helpers that act as the demo agent through the Agent API, exactly as an external AI agent
 * would. The agent key is a server-only env var (AGENT_WALLET_DEMO_API_KEY) and never reaches the browser.
 * Import only from server actions.
 */

export type PurchaseStatus = 'settled' | 'pending' | 'blocked' | 'unavailable' | 'error';

export interface PurchaseOutcome {
  status: PurchaseStatus;
  message: string;
  reasons: string[];
}

interface ApiBody {
  mandateId?: string;
  reasons?: string[];
  error?: { code?: string; message?: string; details?: { reasons?: string[] } };
}

export function demoAgentKey(): string | null {
  const key = process.env.AGENT_WALLET_DEMO_API_KEY;
  return key === undefined || key === '' ? null : key;
}

export const AGENT_NOT_CONNECTED: PurchaseOutcome = {
  status: 'unavailable',
  message: 'The demo agent is not connected yet (AGENT_WALLET_DEMO_API_KEY is not set).',
  reasons: [],
};

async function call(key: string, path: string, body: unknown, idempotent: boolean) {
  const res = await fetch(`${publicConfig().functionsUrl}/agent-api${path}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      ...(idempotent ? { 'idempotency-key': crypto.randomUUID() } : {}),
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as ApiBody };
}

/** Creates a mandate: what the human asked for, a per-purchase cap, optionally one merchant, 10 minutes. */
export async function createMandate(
  key: string,
  input: { intentText: string; maxCents: number; merchantId?: string },
): Promise<{ mandateId: string } | { error: string }> {
  const res = await call(key, '/v1/mandates', { ...input, ttlSeconds: 600 }, false);
  if (res.status !== 201 || res.body.mandateId === undefined) {
    return {
      error: res.body.error?.message ?? `The agent could not get a mandate (${res.status})`,
    };
  }
  return { mandateId: res.body.mandateId };
}

/** Buys one offer under a mandate. Limits, the risk model and the tier rules all apply server-side. */
export async function purchaseUnderMandate(
  key: string,
  mandateId: string,
  offerId: string,
): Promise<PurchaseOutcome> {
  try {
    const res = await call(key, '/v1/purchases', { mandateId, offerId }, true);
    const reasons = res.body.reasons ?? res.body.error?.details?.reasons ?? [];
    if (res.status === 201)
      return { status: 'settled', message: 'Paid silently by your agent.', reasons };
    if (res.status === 202) {
      return { status: 'pending', message: 'Waiting for your one-tap approval.', reasons };
    }
    if (res.status === 403)
      return { status: 'blocked', message: 'Blocked by platform policy.', reasons };
    return {
      status: 'error',
      message: res.body.error?.message ?? `The purchase failed (${res.status})`,
      reasons,
    };
  } catch {
    return { status: 'error', message: 'Could not reach the Agent API', reasons: [] };
  }
}
