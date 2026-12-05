'use client';

import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui';

/**
 * Collects the SEPA mandate and bank details with the Stripe Payment Element. The app never sees the account
 * number. On success it returns the SetupIntent id, which the Human API then confirms server-side.
 */
export function SepaSetup({
  clientSecret,
  onConfirmed,
}: {
  clientSecret: string;
  onConfirmed: (setupIntentId: string) => void;
}) {
  const stripePromise = useMemo<Promise<Stripe | null>>(
    () => loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ''),
    [],
  );
  return (
    <Elements stripe={stripePromise} options={{ clientSecret, appearance: { theme: 'night' } }}>
      <SepaForm onConfirmed={onConfirmed} />
    </Elements>
  );
}

function SepaForm({ onConfirmed }: { onConfirmed: (setupIntentId: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    const { error: submitError, setupIntent } = await stripe.confirmSetup({
      elements,
      redirect: 'if_required',
      confirmParams: { return_url: `${window.location.origin}/onboarding` },
    });
    setBusy(false);
    if (submitError) {
      setError(submitError.message ?? 'Bank details were not accepted');
      return;
    }
    if (setupIntent) onConfirmed(setupIntent.id);
  };

  return (
    <div className="flex flex-col gap-4">
      <PaymentElement options={{ layout: 'tabs' }} />
      {error !== null && (
        <p role="alert" className="text-sm text-coral">
          {error}
        </p>
      )}
      <Button disabled={!stripe || busy} onClick={submit}>
        Authorise SEPA Direct Debit
      </Button>
    </div>
  );
}
