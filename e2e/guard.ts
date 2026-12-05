/**
 * PAYMENTS_MODE=mock makes Stripe calls fake at the function boundary. It must be impossible to enable against
 * the production project (MASTER §4 Phase 7). This guard fails the run if mock mode points at any non-local URL.
 */
export function assertMockSafe(): void {
  if (process.env.PAYMENTS_MODE !== 'mock') return;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url);
  if (!isLocal || url.includes('pvbstfycgvcbktqzrang')) {
    throw new Error(`PAYMENTS_MODE=mock refused: ${url} is not a local stack`);
  }
}
