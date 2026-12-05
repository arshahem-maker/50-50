import { describe, expect, it } from 'vitest';

import { AgentApi } from './api.ts';
import { explainBlock, TOOLS } from './tools.ts';

const KEY = 'aw_test_abc123_' + 'x'.repeat(43);

function fakeApi(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return {
    api: new AgentApi({ baseUrl: 'https://x.test/functions/v1/agent-api', apiKey: KEY, fetchImpl }),
    calls,
  };
}

const tool = (name: string) => TOOLS.find((t) => t.name === name)!;
const key = () => '11111111-1111-4111-8111-111111111111';

describe('money tools send an idempotency key and map responses', () => {
  it('buy_offer sends the key and reports a silent purchase', async () => {
    const { api, calls } = fakeApi(201, { ledgerId: 'l1', status: 'settled' });
    const r = await tool('buy_offer').run(api, { mandateId: key(), offerId: key() }, key);
    expect(r.content[0]!.text).toContain('Bought');
    expect((calls[0]!.init.headers as Record<string, string>)['idempotency-key']).toBe(key());
  });

  it('202 tells the agent to wait for the human, not to retry', async () => {
    const { api } = fakeApi(202, { approvalId: 'ap-9', status: 'pending' });
    const r = await tool('send_money').run(
      api,
      { toHandle: 'maya.r', amountCents: 6000, memo: '' },
      key,
    );
    expect(r.content[0]!.text).toMatch(/Awaiting human approval/);
    expect(r.content[0]!.text).toMatch(/do not retry/);
    expect(r.isError).toBeUndefined();
  });

  it('403 becomes a readable reason and is flagged as an error', async () => {
    const { api } = fakeApi(403, {
      error: {
        code: 'HIGH_RISK',
        message: 'x',
        details: { reasons: ['HIGH_RISK', 'PAYMENT_REDIRECT_INTENT'] },
      },
    });
    const r = await tool('buy_offer').run(api, { mandateId: key(), offerId: key() }, key);
    expect(r.isError).toBe(true);
    expect(r.content[0]!.text).toContain('payment redirect');
    expect(r.content[0]!.text).toContain('Do not retry');
  });
});

describe('read tools and inputs', () => {
  it('get_balance is a GET with the bearer key, and the key never appears in the output', async () => {
    const { api, calls } = fakeApi(200, { balanceCents: 1000, paused: false });
    const r = await tool('get_balance').run(api, {}, key);
    expect(calls[0]!.init.method).toBe('GET');
    expect(r.content[0]!.text).not.toContain(KEY);
  });

  it('search_offers encodes the intent into the query', async () => {
    const { api, calls } = fakeApi(200, { offers: [] });
    await tool('search_offers').run(api, { intent: 'milk & eggs', limit: 5 }, key);
    expect(calls[0]!.url).toContain('intent=milk%20%26%20eggs');
  });

  it('input schemas reject bad handles and non-positive amounts', () => {
    expect(
      tool('send_money').inputSchema.safeParse({ toHandle: 'Maya', amountCents: 100 }).success,
    ).toBe(false);
    expect(
      tool('send_money').inputSchema.safeParse({ toHandle: 'maya.r', amountCents: 0 }).success,
    ).toBe(false);
    expect(
      tool('create_mandate').inputSchema.safeParse({
        intentText: 'x',
        maxCents: 5,
        ttlSeconds: 4000,
      }).success,
    ).toBe(false);
  });

  it('every tool description is written for an agent and states server-side enforcement', () => {
    for (const t of TOOLS) {
      expect(t.description.length).toBeGreaterThan(30);
    }
    expect(tool('buy_offer').description).toMatch(/server-side/);
    expect(tool('send_money').description).toMatch(/waiting for human approval/);
  });
});

describe('explainBlock', () => {
  it('falls back to the code when there are no reasons', () => {
    expect(explainBlock({ error: { code: 'KILL_SWITCH' } })).toContain('paused');
  });
});
