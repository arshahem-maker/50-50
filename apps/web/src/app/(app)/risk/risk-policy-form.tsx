'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';

import { Button, Card } from '@/components/ui';
import { eur } from '@/lib/format';
import { humanApi, HumanApiError } from '@/lib/human-api';
import { AUTONOMY_PRESETS, matchPreset, riskBands } from '@/lib/risk-policy';
import { accessToken } from '@/lib/session';

const BAND_CLASS = { silent: 'bg-mint', one_tap: 'bg-amber', blocked: 'bg-coral' } as const;

/** Sliders for autonomy (silent limit, daily cap) and risk thresholds. Amounts are integer cents. */
export function RiskPolicyForm(props: {
  dailyCapCents: number;
  silentCapCents: number;
  riskOneTap: number;
  riskBlock: number;
}) {
  const [daily, setDaily] = useState(props.dailyCapCents);
  const [silent, setSilent] = useState(Math.min(props.silentCapCents, props.dailyCapCents));
  const [oneTap, setOneTap] = useState(Math.round(props.riskOneTap * 100));
  const [block, setBlock] = useState(Math.round(props.riskBlock * 100));
  const [message, setMessage] = useState<{ text: string; signIn?: boolean } | null>(null);
  const [pending, start] = useTransition();

  const preset = matchPreset(silent, daily);
  const bands = riskBands(oneTap / 100, block / 100);

  const changeOneTap = (v: number) => {
    setOneTap(v);
    if (v > block) setBlock(v);
  };
  const changeBlock = (v: number) => {
    setBlock(v);
    if (v < oneTap) setOneTap(v);
  };
  const changeDaily = (v: number) => {
    setDaily(v);
    if (silent > v) setSilent(v);
  };

  const save = () =>
    start(async () => {
      setMessage(null);
      try {
        await humanApi(await accessToken(), 'PUT', '/policy', {
          dailyCapCents: daily,
          silentCapCents: silent,
          riskOneTap: oneTap / 100,
          riskBlock: block / 100,
        });
        setMessage({ text: 'Saved. Your agents use these settings from their next payment.' });
      } catch (err) {
        if (err instanceof Error && err.message === 'Not signed in') {
          setMessage({ text: 'Sign in to save your settings.', signIn: true });
        } else {
          setMessage({
            text:
              err instanceof HumanApiError || err instanceof Error ? err.message : 'Could not save',
          });
        }
      }
    });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Card>
        <h2 className="text-lg font-medium">How much can agents do on their own?</h2>
        <div
          className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4"
          role="group"
          aria-label="Autonomy level"
        >
          {AUTONOMY_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={preset === p.id}
              onClick={() => setSilent(p.silentCapCents ?? daily)}
              className={`min-h-11 rounded-control border px-3 py-2 text-left ${
                preset === p.id ? 'border-cyan text-text' : 'border-line text-muted hover:text-text'
              }`}
            >
              <span className="block font-medium">{p.label}</span>
              <span className="block text-xs">{p.description}</span>
            </button>
          ))}
        </div>
        <label className="mt-4 flex flex-col gap-1 text-sm text-muted">
          <span>
            Agents pay without asking up to <b className="text-text">{eur(silent)}</b>
          </span>
          <input
            type="range"
            min={0}
            max={daily}
            step={500}
            value={silent}
            onChange={(e) => setSilent(Number(e.target.value))}
            className="accent-cyan"
          />
        </label>
        <label className="mt-4 flex flex-col gap-1 text-sm text-muted">
          <span>
            Daily spending cap <b className="text-text">{eur(daily)}</b>
          </span>
          <input
            type="range"
            min={0}
            max={100000}
            step={1000}
            value={daily}
            onChange={(e) => changeDaily(Number(e.target.value))}
            className="accent-cyan"
          />
        </label>
      </Card>

      <Card>
        <h2 className="text-lg font-medium">What happens at each level of risk?</h2>
        <label className="mt-3 flex flex-col gap-1 text-sm text-muted">
          <span>
            Ask me to approve when risk is at least <b className="text-amber">{oneTap}%</b>
          </span>
          <input
            type="range"
            min={5}
            max={100}
            step={1}
            value={oneTap}
            onChange={(e) => changeOneTap(Number(e.target.value))}
            className="accent-amber"
          />
        </label>
        <label className="mt-4 flex flex-col gap-1 text-sm text-muted">
          <span>
            Block the payment when risk is at least <b className="text-coral">{block}%</b>
          </span>
          <input
            type="range"
            min={5}
            max={100}
            step={1}
            value={block}
            onChange={(e) => changeBlock(Number(e.target.value))}
            className="accent-coral"
          />
        </label>
        <div
          className="mt-4 flex h-8 overflow-hidden rounded-control font-mono text-xs text-bg"
          aria-hidden="true"
        >
          {bands.map((b) => (
            <div
              key={b.tier}
              className={`flex items-center justify-center overflow-hidden whitespace-nowrap ${BAND_CLASS[b.tier]}`}
              style={{ width: `${b.width}%` }}
            >
              {b.width >= 14 ? b.label : ''}
            </div>
          ))}
        </div>
        <p className="mt-2 text-sm text-muted">
          Below {oneTap}%: pays silently (within your limits) · {oneTap}% to {block}%: asks you ·{' '}
          {block}% and above: blocked.
        </p>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save risk & autonomy'}
        </Button>
        {message !== null && (
          <p role="status" className="text-sm text-muted">
            {message.text}{' '}
            {message.signIn === true && (
              <Link href="/login" className="text-cyan underline">
                Sign in
              </Link>
            )}
          </p>
        )}
      </div>
    </form>
  );
}
