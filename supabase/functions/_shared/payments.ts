/**
 * Payment adapter seam. Phase 4 uses the stub (no external charge; the wallet is debited internally).
 * Phase 5 replaces this with Stripe (Shared Payment Token, with a documented fallback). See ADR 0003.
 */
export interface PaymentAdapter {
  name: string;
  stripeRef(): string | null;
}

export const stubPaymentAdapter: PaymentAdapter = {
  name: 'stub',
  stripeRef: () => null,
};
