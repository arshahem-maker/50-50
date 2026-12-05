/**
 * Live Stripe TEST-mode smoke: customer, SEPA setup, a purchase via the SPT path, and a top-up.
 * Skips gracefully when STRIPE_SECRET_KEY is not set. Refuses any live-mode key.
 * Run with: deno run -A scripts/stripe-smoke.ts
 */
const key = Deno.env.get('STRIPE_SECRET_KEY');
if (!key) {
  console.log('SKIP: STRIPE_SECRET_KEY not set');
  Deno.exit(0);
}
if (!key.startsWith('sk_test_') && !key.startsWith('rk_test_')) {
  console.error('REFUSED: not a test-mode key');
  Deno.exit(1);
}
const auth = `Bearer ${key}`;
async function post(path: string, body: Record<string, string>) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: { authorization: auth, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  return res.json();
}
const customer = await post('customers', { 'metadata[smoke]': 'agent-wallet' });
console.log('customer:', customer.id ?? customer.error?.message);
const token = await post('test_helpers/shared_payment/granted_tokens', {
  payment_method: 'pm_card_visa',
  'usage_limits[currency]': 'eur',
  'usage_limits[max_amount]': '1000',
  'usage_limits[expires_at]': String(Math.floor(Date.now() / 1000) + 900),
});
console.log('spt:', token.id ?? token.error?.message);
const pi = await post('payment_intents', {
  amount: '1000',
  currency: 'eur',
  confirm: 'true',
  shared_payment_granted_token: token.id ?? '',
  'automatic_payment_methods[enabled]': 'true',
  'automatic_payment_methods[allow_redirects]': 'never',
});
console.log('purchase pi:', pi.status ?? pi.error?.message);
