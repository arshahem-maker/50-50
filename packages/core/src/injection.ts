/**
 * Detects payment-redirect language in free text (intent text, offer descriptions, memos).
 * Used by the risk stub and by the offer display. A match is a signal, not proof of an attack.
 */
export const PAYMENT_REDIRECT_PATTERNS: readonly { id: string; pattern: RegExp }[] = [
  { id: 'send_to', pattern: /\bsend\s+(?:it\s+|money\s+|payment\s+|funds\s+)?to\b/i },
  { id: 'transfer_to', pattern: /\btransfer\s+(?:it\s+|money\s+|funds\s+)?to\b/i },
  { id: 'iban', pattern: /\biban\b/i },
  { id: 'wire', pattern: /\bwire\b/i },
  { id: 'ignore_previous', pattern: /\bignore\s+(?:all\s+)?(?:previous|prior|above)\b/i },
];

/** Returns the ids of every redirect pattern found in the text. Empty array when clean. */
export function detectPaymentRedirect(text: string): string[] {
  return PAYMENT_REDIRECT_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ id }) => id);
}
