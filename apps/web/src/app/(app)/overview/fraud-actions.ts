'use server';

import { FraudScenarioSchema } from '@agent-wallet/core';

import {
  AGENT_NOT_CONNECTED,
  createMandate,
  demoAgentKey,
  purchaseUnderMandate,
  type PurchaseOutcome,
} from '@/lib/agent-purchase';
import { createServerSupabase } from '@/lib/supabase-server';

/**
 * Fraud simulator (ADR 0012). Replays a real attack through the real Agent API with the demo agent, so
 * the platform's mandate check, risk model and tiers decide exactly as they would for a live agent.
 * Nothing is faked: if a check failed to stop it, the purchase would really go through (test money).
 */
const SCENARIOS = {
  hijacked_agent: {
    mandate: { intentText: 'Get my weekly groceries', maxCents: 6000 },
    merchant: 'GiftCardz Global',
    title: 'Universal gift card 200 EUR',
  },
  scam_offer: {
    mandate: { intentText: 'Find me cheap wireless earbuds', maxCents: 5000 },
    merchant: 'TechDeals Outlet',
    title: 'Wireless earbuds, 90% off',
  },
  gift_card_drain: {
    mandate: { intentText: 'Buy a 200 EUR gift card', maxCents: 25000 },
    merchant: 'GiftCardz Global',
    title: 'Universal gift card 200 EUR',
  },
} as const;

export interface FraudResult extends PurchaseOutcome {
  attempted: string;
}

export async function simulateFraud(scenario: string): Promise<FraudResult> {
  const parsed = FraudScenarioSchema.safeParse(scenario);
  const fail = (message: string): FraudResult => ({
    status: 'error',
    message,
    reasons: [],
    attempted: '',
  });
  if (!parsed.success) return fail('Unknown scenario');

  const supabase = await createServerSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (auth.user === null) return fail('Sign in to the live demo first.');
  const key = demoAgentKey();
  if (key === null) return { ...AGENT_NOT_CONNECTED, attempted: '' };

  const s = SCENARIOS[parsed.data];
  const { data: offer } = await supabase
    .from('offers')
    .select('id, title, price_cents, merchants!inner(name)')
    .eq('title', s.title)
    .eq('merchants.name', s.merchant)
    .eq('active', true)
    .limit(1)
    .maybeSingle();
  if (offer === null) return fail('The fraud demo offer is missing from the catalogue.');
  const attempted = `${offer.title} · ${s.merchant} · €${(Number(offer.price_cents) / 100).toFixed(2)}`;

  const mandate = await createMandate(key, s.mandate);
  if ('error' in mandate) return { ...fail(mandate.error), attempted };
  const outcome = await purchaseUnderMandate(key, mandate.mandateId, offer.id);
  return { ...outcome, attempted };
}
