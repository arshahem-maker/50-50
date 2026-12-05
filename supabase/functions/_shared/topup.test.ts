import { assertEquals } from 'jsr:@std/assert@^1';

import { autoTopupDue, topupAllowed, type TopupPolicy, type TopupState } from './topup.ts';

const policy = { amountCents: 20000, unsettledCapCents: 30000, maxPerDay: 1 };

Deno.test('top-up allowed when under both caps', () => {
  assertEquals(topupAllowed(policy, { pendingCents: 0, topupsToday: 0 }), { ok: true });
});

Deno.test('per-day count blocks a second top-up', () => {
  assertEquals(topupAllowed(policy, { pendingCents: 0, topupsToday: 1 }), {
    ok: false,
    reason: 'CAP_PER_DAY',
  });
});

Deno.test('unsettled cap counts pending money, including the new amount', () => {
  assertEquals(topupAllowed(policy, { pendingCents: 10000, topupsToday: 0 }), { ok: true });
  assertEquals(topupAllowed(policy, { pendingCents: 10001, topupsToday: 0 }), {
    ok: false,
    reason: 'CAP_UNSETTLED',
  });
});

const base: TopupPolicy = {
  mode: 'auto',
  thresholdCents: 10000,
  amountCents: 20000,
  maxPerDay: 1,
  unsettledCapCents: 30000,
  weekday: null,
};
const state: TopupState = {
  balanceCents: 9999,
  pendingCents: 0,
  topupsToday: 0,
  topupsThisWeek: 0,
  weekdayRome: 1,
};

Deno.test('auto mode tops up only below the threshold', () => {
  assertEquals(autoTopupDue(base, state), true);
  assertEquals(autoTopupDue(base, { ...state, balanceCents: 10000 }), false);
});

Deno.test('weekly mode tops up on the chosen weekday, once a week', () => {
  const weekly: TopupPolicy = { ...base, mode: 'weekly', weekday: 1 };
  assertEquals(autoTopupDue(weekly, state), true);
  assertEquals(autoTopupDue(weekly, { ...state, weekdayRome: 2 }), false);
  assertEquals(autoTopupDue(weekly, { ...state, topupsThisWeek: 1 }), false);
});

Deno.test('manual mode is never scheduled', () => {
  assertEquals(autoTopupDue({ ...base, mode: 'manual' }, state), false);
});
