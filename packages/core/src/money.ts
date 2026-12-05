import { AgentWalletError } from './errors.ts';

/** Integer cents, EUR only. Never floats for money. */

export function assertCents(value: unknown, field = 'amount'): asserts value is number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new AgentWalletError(
      'INVALID_AMOUNT',
      `${field} must be a non-negative safe integer number of cents`,
    );
  }
}

/**
 * Parses user input into integer cents.
 * Accepts "25", "25.5", "25,50", "€25.50", "1.234,56", "1,234.56", " 25 €".
 * Rejects negatives, more than two decimals, and values that overflow a safe integer.
 */
export function toCents(input: string | number): number {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) {
      throw new AgentWalletError('INVALID_AMOUNT', 'amount must be a non-negative number');
    }
    return numberToCents(input);
  }

  const cleaned = input.replace(/€/g, '').replace(/\s+/g, '').trim();
  if (cleaned === '' || cleaned.startsWith('-')) {
    throw new AgentWalletError('INVALID_AMOUNT', `cannot parse amount: "${input}"`);
  }

  // Decide which separator is the decimal point: the last one wins when both appear.
  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');
  let normalised: string;
  if (lastDot !== -1 && lastComma !== -1) {
    const decimal = lastDot > lastComma ? '.' : ',';
    const thousands = decimal === '.' ? ',' : '.';
    normalised = cleaned.split(thousands).join('').replace(decimal, '.');
  } else if (lastComma !== -1) {
    normalised = cleaned.replace(',', '.');
  } else {
    normalised = cleaned;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalised)) {
    throw new AgentWalletError('INVALID_AMOUNT', `cannot parse amount: "${input}"`);
  }
  const [whole = '0', frac = ''] = normalised.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) {
    throw new AgentWalletError('INVALID_AMOUNT', 'amount overflows');
  }
  return cents;
}

function numberToCents(value: number): number {
  const cents = Math.round(value * 100);
  if (!Number.isSafeInteger(cents)) {
    throw new AgentWalletError('INVALID_AMOUNT', 'amount overflows');
  }
  return cents;
}

export type EurLocale = 'it-IT' | 'en-IE';

/** Formats integer cents as EUR for display. Uses the locale's own symbol placement and grouping. */
export function formatEUR(cents: number, locale: EurLocale = 'en-IE'): string {
  assertCents(cents, 'cents');
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(cents / 100);
}
