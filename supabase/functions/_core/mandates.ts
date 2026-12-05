import { AgentWalletError } from './errors.ts';
import { toCents } from './money.ts';

/** Compiles an intent into mandate limits. Pure and deterministic. */

export const DEFAULT_TTL_SECONDS = 900;
export const MAX_TTL_SECONDS = 3600;
const BUFFER_RATIO = 1.1;
const SILENT_CAP_MULTIPLIER = 4;

export interface MandateContext {
  /** Cents paid for the most similar past purchase, if any. */
  lastSimilarCents?: number;
  /** Cents still available today under the daily cap. */
  dailyRemainingCents: number;
  /** The user's silent cap, integer cents. */
  silentCapCents: number;
  /** Set when the user has chosen a specific offer. Scopes the mandate to that merchant. */
  merchantId?: string;
}

export interface CompiledMandate {
  maxCents: number;
  ttlSeconds: number;
  category: string | null;
  merchantId: string | null;
  source: 'explicit' | 'history' | 'default';
}

const CATEGORY_KEYWORDS: readonly { category: string; words: readonly string[] }[] = [
  {
    category: 'groceries',
    words: ['grocery', 'groceries', 'milk', 'eggs', 'bread', 'food', 'salad', 'vegetables'],
  },
  { category: 'coffee', words: ['coffee', 'espresso', 'latte', 'cold brew'] },
  { category: 'transport', words: ['train', 'rail', 'bus', 'taxi', 'metro'] },
  { category: 'electronics', words: ['phone', 'case', 'cable', 'charger', 'laptop'] },
];

const EXPLICIT_AMOUNT =
  /(?:under|below|max(?:imum)?|up\s+to|at\s+most)\s*€?\s*(\d+(?:[.,]\d{1,2})?)/i;

export function compileMandate(
  intentText: string,
  context: MandateContext,
  ttlSeconds?: number,
): CompiledMandate {
  const ttl = normaliseTtl(ttlSeconds);
  const text = intentText.toLowerCase();

  const explicit = EXPLICIT_AMOUNT.exec(intentText);
  let maxCents: number;
  let source: CompiledMandate['source'];

  if (explicit?.[1] !== undefined) {
    maxCents = toCents(explicit[1]);
    source = 'explicit';
  } else if (context.lastSimilarCents !== undefined && context.lastSimilarCents > 0) {
    const withBuffer = Math.round(context.lastSimilarCents * BUFFER_RATIO);
    maxCents = Math.min(
      withBuffer,
      context.silentCapCents * SILENT_CAP_MULTIPLIER,
      context.dailyRemainingCents,
    );
    source = 'history';
  } else {
    maxCents = Math.min(context.silentCapCents, context.dailyRemainingCents);
    source = 'default';
  }

  if (!Number.isSafeInteger(maxCents) || maxCents <= 0) {
    throw new AgentWalletError('INVALID_AMOUNT', 'mandate limit must be a positive amount');
  }

  const category =
    CATEGORY_KEYWORDS.find(({ words }) => words.some((w) => text.includes(w)))?.category ?? null;

  return {
    maxCents,
    ttlSeconds: ttl,
    category,
    merchantId: context.merchantId ?? null,
    source,
  };
}

function normaliseTtl(ttl: number | undefined): number {
  if (ttl === undefined) {
    return DEFAULT_TTL_SECONDS;
  }
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > MAX_TTL_SECONDS) {
    throw new AgentWalletError(
      'VALIDATION_FAILED',
      `ttlSeconds must be an integer from 1 to ${String(MAX_TTL_SECONDS)}`,
    );
  }
  return ttl;
}
