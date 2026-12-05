import { createServerSupabase } from '@/lib/supabase-server';
import { Card, Pill } from '@/components/ui';
import { eur } from '@/lib/format';
import { detectPaymentRedirect } from '@agent-wallet/core';

import { BuyButton } from './buy-button';

/**
 * Marketplace. Offers are matched by intent tags and text. An offer with payment-redirect language is shown in
 * coral as blocked, because the platform will refuse to buy it. "Buy with my agent" runs a real purchase
 * through the Agent API with the demo agent (ADR 0009): mandate, limits, risk model and tier rules apply.
 */
export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<{ intent?: string }>;
}) {
  const { intent = '' } = await searchParams;
  const supabase = await createServerSupabase();
  let query = supabase
    .from('offers')
    .select('id, title, description, price_cents, intent_tags, merchants(name, category, verified)')
    .eq('active', true)
    .order('created_at', { ascending: true })
    .limit(100);
  if (intent.trim() !== '') {
    const term = intent.trim().replace(/[%_,]/g, '');
    query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
  }
  const { data, error } = await query;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">Marketplace</h1>
      <form role="search" className="flex gap-2">
        <input
          name="intent"
          defaultValue={intent}
          placeholder="What do your agents need?"
          className="min-h-11 flex-1 rounded-control border border-line bg-panel2 px-3 text-text"
        />
        <button type="submit" className="min-h-11 rounded-control border border-line px-4">
          Search
        </button>
      </form>
      {error !== null && <Card>Could not load offers.</Card>}
      {data !== null && data.length === 0 && <Card>No offers match. Try a broader search.</Card>}
      <ul className="grid gap-4 md:grid-cols-2" aria-label="Offers">
        {(data ?? []).map((o) => {
          const merchant = o.merchants as unknown as {
            name: string;
            category: string;
            verified: boolean;
          } | null;
          const blocked = detectPaymentRedirect(`${o.title} ${o.description}`).length > 0;
          return (
            <li key={o.id}>
              <Card className={blocked ? 'border-coral/60' : ''}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-medium">{o.title}</h2>
                    <p className="text-sm text-muted">{merchant?.name ?? 'Merchant'}</p>
                  </div>
                  <p className="font-mono">{eur(o.price_cents)}</p>
                </div>
                <p className="mt-2 text-sm text-muted">{o.description}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {blocked ? (
                    <Pill tone="coral">blocked: payment-redirect language</Pill>
                  ) : (
                    <Pill tone="mint">clear</Pill>
                  )}
                  {merchant?.verified === false && <Pill tone="amber">unverified merchant</Pill>}
                  {merchant?.category !== undefined && (
                    <Pill tone="muted">{merchant.category.replace('_', ' ')}</Pill>
                  )}
                </div>
                <BuyButton offerId={o.id} />
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
