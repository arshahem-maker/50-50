import { detectPaymentRedirect } from '@agent-wallet/core';

export interface OfferRow {
  id: string;
  title: string;
  description: string;
  price_cents: number;
  intent_tags: string[];
  merchant_id: string;
  merchant: { name: string; verified: boolean; trust_score: number };
}

export interface RankedOffer {
  offerId: string;
  merchantId: string;
  title: string;
  merchantName: string;
  merchantVerified: boolean;
  priceCents: number;
  score: number;
  matchedBy: string[];
  withinCapCents: number;
  redirectSignals: string[];
}

/** Lowercase word tokens of length ≥ 2. */
export function tokenize(text: string): string[] {
  return [
    ...new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 2),
    ),
  ];
}

/**
 * Matches offers by tag overlap and text, ranks by price × (1 − merchant trust), lower is better.
 * Offers with payment-redirect language are kept but flagged, so the reason a purchase will be blocked is visible.
 */
export function rankOffers(
  offers: OfferRow[],
  intent: string,
  withinCapCents: number,
  limit: number,
): RankedOffer[] {
  const tokens = tokenize(intent);
  const ranked: RankedOffer[] = [];
  for (const offer of offers) {
    const text = `${offer.title} ${offer.description}`.toLowerCase();
    const matchedBy = [
      ...new Set([
        ...offer.intent_tags.filter((tag) => tokens.some((t) => tag.toLowerCase().includes(t))),
        ...tokens.filter((t) => text.includes(t)),
      ]),
    ];
    if (matchedBy.length === 0) {
      continue;
    }
    const trust = Math.min(1, Math.max(0, offer.merchant.trust_score));
    ranked.push({
      offerId: offer.id,
      merchantId: offer.merchant_id,
      title: offer.title,
      merchantName: offer.merchant.name,
      merchantVerified: offer.merchant.verified,
      priceCents: offer.price_cents,
      score: Math.round(offer.price_cents * (1 - trust)),
      matchedBy,
      withinCapCents,
      redirectSignals: detectPaymentRedirect(`${offer.title} ${offer.description}`),
    });
  }
  return ranked.sort((a, b) => a.score - b.score || a.priceCents - b.priceCents).slice(0, limit);
}
