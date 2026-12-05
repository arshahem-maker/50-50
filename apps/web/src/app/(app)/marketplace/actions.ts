'use server';

import { MarketplaceBuyRequestSchema } from '@agent-wallet/core';

import { publicConfig } from '@/lib/config';
import { demoAccess } from '@/lib/demo-agent';
import { createServerSupabase } from '@/lib/supabase-server';

export interface BuyResult {
  status: 'settled' | 'pending' | 'blocked' | 'unavailable' | 'error';
  message: string;
  reasons: string[];
}

interface ApiBody {
  mandateId?: string;
  reasons?: string[];
  error?: { code?: string; message?: string; details?: { reasons?: string[] } };
}

/**
 * Asks the demo agent to buy one offer through the Agent API, exactly as an AI agent would:
 * it creates a mandate for this offer only (price cap, this merchant, 10 minutes), then purchases
 * under it. Limits, the risk model and the tier rules all apply (ADR 0010).
 * The agent key is a server-only env var and never reaches the browser.
 */
export async function buyWithAgent(offerId: string): Promise<BuyResult> {
  const parsed = MarketplaceBuyRequestSchema.safeParse({ offerId });
  if (!parsed.success) return { status: 'error', message: 'Unknown offer', reasons: [] };

  // The catalogue is public, but spending from the demo wallet is not: owner only (ADR 0010).
  const supabase = await createServerSupabase();
  const { data: auth } = await supabase.auth.getUser();
  const access = demoAccess({
    sessionUserId: auth.user?.id ?? null,
    demoOwnerId: process.env.AGENT_WALLET_DEMO_USER_ID,
    demoKey: process.env.AGENT_WALLET_DEMO_API_KEY,
  });
  if (!access.ok) {
    const message =
      access.reason === 'not-configured'
        ? 'The demo agent is not connected yet.'
        : access.reason === 'sign-in'
          ? 'Sign in to buy with your agent.'
          : 'Only the demo owner can buy with the demo agent.';
    return { status: access.reason === 'not-configured' ? 'unavailable' : 'error', message, reasons: [] };
  }
  const key = process.env.AGENT_WALLET_DEMO_API_KEY as string;

  // Price and merchant come from the catalogue, never from the browser.
  const { data: offer } = await supabase
    .from('offers')
    .select('id, title, price_cents, merchant_id, active')
    .eq('id', parsed.data.offerId)
    .maybeSingle();
  if (offer === null || !offer.active) {
    return { status: 'error', message: 'This offer is no longer available', reasons: [] };
  }

  const base = `${publicConfig().functionsUrl}/agent-api`;
  const call = async (path: string, body: unknown, idempotent: boolean) => {
    const res = await fetch(`${base}${path}`, {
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
  };

  try {
    const mandate = await call(
      '/v1/mandates',
      {
        intentText: `Buy ${offer.title} from the marketplace`,
        maxCents: Number(offer.price_cents),
        merchantId: offer.merchant_id,
        ttlSeconds: 600,
      },
      false,
    );
    if (mandate.status !== 201 || mandate.body.mandateId === undefined) {
      return {
        status: 'error',
        message:
          mandate.body.error?.message ?? `The agent could not get a mandate (${mandate.status})`,
        reasons: [],
      };
    }

    const purchase = await call(
      '/v1/purchases',
      { mandateId: mandate.body.mandateId, offerId: offer.id },
      true,
    );
    const reasons = purchase.body.reasons ?? purchase.body.error?.details?.reasons ?? [];
    if (purchase.status === 201) {
      return { status: 'settled', message: 'Paid silently by your agent.', reasons };
    }
    if (purchase.status === 202) {
      return { status: 'pending', message: 'Waiting for your one-tap approval.', reasons };
    }
    if (purchase.status === 403) {
      return { status: 'blocked', message: 'Blocked by platform policy.', reasons };
    }
    return {
      status: 'error',
      message: purchase.body.error?.message ?? `The purchase failed (${purchase.status})`,
      reasons,
    };
  } catch {
    return { status: 'error', message: 'Could not reach the Agent API', reasons: [] };
  }
}
