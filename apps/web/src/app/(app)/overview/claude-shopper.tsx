'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Button, Card, Pill, type Tone } from '@/components/ui';
import { REASON_LABEL, eur } from '@/lib/format';

import { askClaudeToShop, type ClaudeShopResult } from './claude-actions';

const TONE: Record<string, Tone> = {
  settled: 'mint',
  pending: 'amber',
  blocked: 'coral',
  unavailable: 'muted',
  error: 'coral',
};
const LABEL: Record<string, string> = {
  settled: 'paid',
  pending: 'needs your tap',
  blocked: 'blocked',
  unavailable: 'unavailable',
  error: 'failed',
};

const EXAMPLES = [
  'Get my weekly groceries from Esselunga',
  'Buy noise-cancelling headphones',
  'Find me the cheapest wireless earbuds deal',
];

/** Ask Claude to shop: the request and budget become the mandate; Claude buys inside it. */
export function ClaudeShopper() {
  const router = useRouter();
  const [prompt, setPrompt] = useState('');
  const [budget, setBudget] = useState('60');
  const [result, setResult] = useState<ClaudeShopResult | null>(null);
  const [pending, start] = useTransition();

  const submit = (text: string) =>
    start(async () => {
      setResult(null);
      const budgetCents = Math.round(Number(budget.replace(',', '.')) * 100);
      setResult(await askClaudeToShop({ prompt: text, budgetCents }));
      router.refresh();
    });

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-medium">Ask Claude to shop</h2>
        <p className="mt-1 text-sm text-muted">
          Your words and budget become the mandate. Claude searches the marketplace and buys inside
          it; Kyvra&apos;s limits and fraud check decide every payment.
        </p>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (prompt.trim().length >= 3) submit(prompt);
        }}
      >
        <label className="flex flex-col gap-1 text-sm text-muted">
          What should Claude buy?
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="e.g. Get my weekly groceries from Esselunga"
            className="rounded-control border border-line bg-panel2 px-3 py-2 text-text"
          />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm text-muted">
            Budget per purchase (€)
            <input
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              inputMode="decimal"
              className="min-h-11 w-32 rounded-control border border-line bg-panel2 px-3 font-mono text-text"
            />
          </label>
          <Button type="submit" disabled={pending || prompt.trim().length < 3}>
            {pending ? 'Claude is shopping…' : 'Ask Claude'}
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              disabled={pending}
              onClick={() => {
                setPrompt(ex);
                submit(ex);
              }}
              className="min-h-11 rounded-pill border border-line px-3 text-left text-sm text-muted hover:bg-panel2 hover:text-text"
            >
              {ex}
            </button>
          ))}
        </div>
      </form>

      {result !== null && (
        <div role="status" className="flex flex-col gap-3 border-t border-line pt-4">
          {result.searches.length > 0 && (
            <p className="text-xs text-muted">
              Searched: {result.searches.map((s) => `“${s}”`).join(', ')}
            </p>
          )}
          {result.purchases.map((p, i) => (
            <div key={i} className="rounded-control bg-bg p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {p.title} <span className="text-muted">· {p.merchant}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-mono">{eur(p.priceCents)}</span>
                  <Pill tone={TONE[p.status] ?? 'muted'}>{LABEL[p.status] ?? p.status}</Pill>
                </span>
              </div>
              {p.reasons.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {p.reasons.map((code) => (
                    <Pill key={code} tone="muted">
                      {REASON_LABEL[code] ?? code}
                    </Pill>
                  ))}
                </div>
              )}
              {p.status === 'pending' && (
                <Link href="/approvals" className="mt-2 inline-block text-cyan underline">
                  Approve in Approvals
                </Link>
              )}
            </div>
          ))}
          <p className={result.ok ? 'text-text' : 'text-coral'}>{result.reply}</p>
        </div>
      )}
    </Card>
  );
}
