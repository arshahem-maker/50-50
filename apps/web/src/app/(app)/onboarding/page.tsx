'use client';

import { useState, useTransition } from 'react';

import { Button, Card, Pill } from '@/components/ui';
import { accessToken } from '@/lib/session';
import { humanApi, HumanApiError } from '@/lib/human-api';
import { SepaSetup } from '@/components/sepa-setup';

const STEPS = ['Connect bank', 'Starting balance', 'Top-up plan', 'Done'] as const;

/**
 * Account setup. Step 1 creates a SEPA SetupIntent. The browser confirms it with the Stripe Payment Element
 * (wired in the Phase 7 completion), then the funding source is activated. Steps 2 and 3 set the plan.
 */
export default function OnboardingPage() {
  const [step, setStep] = useState(0);
  const [setupIntentId, setSetupIntentId] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [ibanLast4, setIbanLast4] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const startSetup = () =>
    start(async () => {
      setError(null);
      try {
        const res = await humanApi<{ setupIntentId: string }>(
          await accessToken(),
          'POST',
          '/setup-intent',
        );
        setSetupIntentId(res.setupIntentId);
      } catch (err) {
        setError(err instanceof HumanApiError ? err.message : 'Could not start bank setup');
      }
    });

  const confirm = (id: string) =>
    start(async () => {
      setError(null);
      try {
        const res = await humanApi<{ ibanLast4: string | null }>(
          await accessToken(),
          'POST',
          '/confirm-funding',
          { setupIntentId },
        );
        setIbanLast4(res.ibanLast4);
        setStep(1);
      } catch (err) {
        setError(err instanceof HumanApiError ? err.message : 'Bank not confirmed yet');
      }
    });

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-medium">Set up your account</h1>
        <div
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={0}
          aria-valuemax={STEPS.length}
          aria-valuenow={step + 1}
          className="mt-3 h-2 overflow-hidden rounded-pill bg-panel2"
        >
          <div
            className="h-full bg-cyan transition-[width]"
            style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
          />
        </div>
        <p className="mt-2 text-sm text-muted">
          Step {step + 1} of {STEPS.length}: {STEPS[step]}
        </p>
      </div>

      {error !== null && (
        <p role="alert" className="text-sm text-coral">
          {error}
        </p>
      )}

      {step === 0 && (
        <Card>
          <p className="text-muted">
            Connect your bank once with SEPA Direct Debit. Agents never see your bank details.
          </p>
          {setupIntentId === null ? (
            <Button className="mt-4" disabled={pending} onClick={startSetup}>
              Connect bank
            </Button>
          ) : (
            <div className="mt-4 flex flex-col gap-3">
              <p className="text-sm text-muted">
                Confirm the mandate with your bank details, then continue.
              </p>
              <Button disabled={pending} onClick={() => confirm(setupIntentId ?? '')}>
                I have confirmed my bank
              </Button>
            </div>
          )}
        </Card>
      )}

      {step === 1 && (
        <Card>
          <p>
            Bank connected
            {ibanLast4 ? (
              <>
                {' '}
                ending <span className="font-mono">{ibanLast4}</span>
              </>
            ) : null}
            .
          </p>
          <Button className="mt-4" onClick={() => setStep(2)}>
            Continue
          </Button>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <p className="text-muted">
            Automatic top-up keeps your balance above the threshold. You can change this in
            Settings.
          </p>
          <Button className="mt-4" onClick={() => setStep(3)}>
            Use automatic top-up
          </Button>
        </Card>
      )}

      {step === 3 && (
        <Card glow>
          <Pill tone="mint">ready</Pill>
          <p className="mt-3">Your account is ready. Create an agent to get started.</p>
        </Card>
      )}
    </div>
  );
}
