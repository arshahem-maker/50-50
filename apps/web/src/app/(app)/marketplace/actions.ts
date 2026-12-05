'use server';

import { MarketplaceBuyRequestSchema } from '@agent-wallet/core';

import {
  AGENT_NOT_CONNECTED,
  createMandate,
  demoAgentKey,
  purchaseUnderMandate,
  type PurchaseOutcome,
} from '@/lib/agent-purchase';
import { createServerSupabase } from '@/lib/supabase-server';

export type BuyResult = PurchaseOutcome;

/**
 * Asks the demo agent to buy one offer through the Agent API, exactly as an AI agent would:
 * it creates a mandate for this offer only (price cap, this merchant, 10 minutes), then purchases
 * under it. Limits, the risk model and the tier rules all apply (ADR 0010). Needs a signed-in
 * session, so anonymous visitors cannot spend the demo wallet (ADR 0012).
 */
export async function buyWithAgent(offerId: string): Promise<BuyResult> {
  const parsed = MarketplaceBuyRequestSchema.safeParse({ offerId });
  if (!parsed.success) return { status: 'error', message: 'Unknown offer', reasons: [] };

  const supabase = await createServerSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (auth.user === null) {
    return {
      status: 'unavailable',
      message: 'Sign in to the live demo first, then your agent can buy.',
      reasons: [],
    };
  }

  const key = demoAgentKey();
  if (key === null) return AGENT_NOT_CONNECTED;

  // Price and merchant come from the catalogue, never from the browser.
  const { data: offer } = await supabase
    .from('offers')
    .select('id, title, price_cents, merchant_id, active')
    .eq('id', parsed.data.offerId)
    .maybeSingle();
  if (offer === null || !offer.active) {
    return { status: 'error', message: 'This offer is no longer available', reasons: [] };
  }

  try {
    const mandate = await createMandate(key, {
      intentText: `Buy ${offer.title} from the marketplace`,
      maxCents: Number(offer.price_cents),
      merchantId: offer.merchant_id,
    });
    if ('error' in mandate) return { status: 'error', message: mandate.error, reasons: [] };
    return await purchaseUnderMandate(key, mandate.mandateId, offer.id);
  } catch {
    return { status: 'error', message: 'Could not reach the Agent API', reasons: [] };
  }
}
