import { describe, expect, it } from 'vitest';

import {
  BalanceResponseSchema,
  ClaudeShopRequestSchema,
  FraudScenarioSchema,
  CreateAgentRequestSchema,
  CreateMandateRequestSchema,
  DecideApprovalRequestSchema,
  EuroInputSchema,
  HandleSchema,
  IdempotencyKeySchema,
  LedgerQuerySchema,
  OffersQuerySchema,
  PolicyUpdateSchema,
  PurchaseRequestSchema,
  TransferRequestSchema,
} from './schemas.ts';

const uuid = '11111111-1111-4111-8111-111111111111';

describe('IdempotencyKeySchema', () => {
  it.each([uuid, 'abcdefghijklmnop', 'A_b-C_d-E_f-G_h-I_j-K_l-M_n-O_p-Q_r'])(
    'accepts %s',
    (key) => {
      expect(IdempotencyKeySchema.safeParse(key).success).toBe(true);
    },
  );

  it.each(['short', 'has spaces in it here', 'x'.repeat(65), 'with/slash/values123'])(
    'rejects %j',
    (key) => {
      expect(IdempotencyKeySchema.safeParse(key).success).toBe(false);
    },
  );
});

describe('HandleSchema', () => {
  it.each(['arsh.demo', 'maya.r', 'abc', 'a_b-c.d'])('accepts %s', (h) => {
    expect(HandleSchema.safeParse(h).success).toBe(true);
  });

  it.each(['ab', 'UPPER', 'has space', 'x'.repeat(31), 'bad!char'])('rejects %j', (h) => {
    expect(HandleSchema.safeParse(h).success).toBe(false);
  });
});

describe('Agent API schemas', () => {
  it('offers query coerces limit and applies defaults', () => {
    expect(OffersQuerySchema.parse({ intent: 'coffee', limit: '5' })).toEqual({
      intent: 'coffee',
      limit: 5,
    });
    expect(OffersQuerySchema.parse({ intent: 'coffee' }).limit).toBe(10);
    expect(OffersQuerySchema.safeParse({ intent: 'x', limit: 0 }).success).toBe(false);
    expect(OffersQuerySchema.safeParse({ intent: '   ' }).success).toBe(false);
  });

  it('mandate request defaults the TTL and rejects zero amounts', () => {
    const parsed = CreateMandateRequestSchema.parse({ intentText: 'groceries', maxCents: 5000 });
    expect(parsed.ttlSeconds).toBe(900);
    expect(CreateMandateRequestSchema.safeParse({ intentText: 'x', maxCents: 0 }).success).toBe(
      false,
    );
    expect(
      CreateMandateRequestSchema.safeParse({ intentText: 'x', maxCents: 5000, ttlSeconds: 3601 })
        .success,
    ).toBe(false);
    expect(
      CreateMandateRequestSchema.safeParse({ intentText: 'x', maxCents: 5000, merchantId: 'nope' })
        .success,
    ).toBe(false);
  });

  it('purchase request requires uuids', () => {
    expect(PurchaseRequestSchema.safeParse({ mandateId: uuid, offerId: uuid }).success).toBe(true);
    expect(PurchaseRequestSchema.safeParse({ mandateId: 'x', offerId: uuid }).success).toBe(false);
  });

  it('transfer request validates handle, amount and memo length', () => {
    const ok = TransferRequestSchema.parse({ toHandle: 'maya.r', amountCents: 1000 });
    expect(ok.memo).toBe('');
    expect(TransferRequestSchema.safeParse({ toHandle: 'Maya', amountCents: 1000 }).success).toBe(
      false,
    );
    expect(TransferRequestSchema.safeParse({ toHandle: 'maya.r', amountCents: 1.5 }).success).toBe(
      false,
    );
    expect(
      TransferRequestSchema.safeParse({
        toHandle: 'maya.r',
        amountCents: 1000,
        memo: 'x'.repeat(141),
      }).success,
    ).toBe(false);
  });

  it('ledger query applies limit default and bounds', () => {
    expect(LedgerQuerySchema.parse({}).limit).toBe(25);
    expect(LedgerQuerySchema.safeParse({ limit: 101 }).success).toBe(false);
  });

  it('balance response requires all five fields', () => {
    expect(
      BalanceResponseSchema.safeParse({
        balanceCents: 1,
        pendingCents: 0,
        dailySpentCents: 0,
        dailyCapCents: 25000,
        paused: false,
      }).success,
    ).toBe(true);
    expect(BalanceResponseSchema.safeParse({ balanceCents: 1 }).success).toBe(false);
  });
});

describe('Human API schemas', () => {
  it('policy update requires at least one field', () => {
    expect(PolicyUpdateSchema.safeParse({}).success).toBe(false);
    expect(PolicyUpdateSchema.safeParse({ topupMode: 'weekly' }).success).toBe(true);
    expect(PolicyUpdateSchema.safeParse({ topupMode: 'daily' }).success).toBe(false);
    expect(PolicyUpdateSchema.safeParse({ weekday: 7 }).success).toBe(false);
    expect(PolicyUpdateSchema.safeParse({ weekday: null }).success).toBe(true);
  });

  it('risk thresholds are bounded, rounded and ordered', () => {
    expect(PolicyUpdateSchema.parse({ riskOneTap: 0.304, riskBlock: 0.8 })).toEqual({
      riskOneTap: 0.3,
      riskBlock: 0.8,
    });
    expect(PolicyUpdateSchema.safeParse({ riskOneTap: 0.01 }).success).toBe(false);
    expect(PolicyUpdateSchema.safeParse({ riskBlock: 1.2 }).success).toBe(false);
    expect(PolicyUpdateSchema.safeParse({ riskOneTap: 0.9, riskBlock: 0.5 }).success).toBe(false);
  });

  it('agent name is trimmed and bounded', () => {
    expect(CreateAgentRequestSchema.parse({ name: '  Shopper  ' }).name).toBe('Shopper');
    expect(CreateAgentRequestSchema.safeParse({ name: '' }).success).toBe(false);
  });

  it('decision is approve or decline only', () => {
    expect(DecideApprovalRequestSchema.safeParse({ decision: 'approve' }).success).toBe(true);
    expect(DecideApprovalRequestSchema.safeParse({ decision: 'maybe' }).success).toBe(false);
  });

  it('euro input schema converts text to cents and reports bad input as an issue', () => {
    expect(EuroInputSchema.parse('€25,50')).toBe(2550);
    const bad = EuroInputSchema.safeParse('twelve');
    expect(bad.success).toBe(false);
  });
});

describe('ClaudeShopRequestSchema', () => {
  it('accepts a request with a budget in cents', () => {
    const ok = ClaudeShopRequestSchema.parse({ prompt: '  weekly groceries ', budgetCents: 5000 });
    expect(ok.prompt).toBe('weekly groceries');
  });
  it('rejects empty prompts and budgets outside 1 to 500 euro', () => {
    expect(ClaudeShopRequestSchema.safeParse({ prompt: '', budgetCents: 5000 }).success).toBe(
      false,
    );
    expect(ClaudeShopRequestSchema.safeParse({ prompt: 'tv', budgetCents: 50001 }).success).toBe(
      false,
    );
    expect(ClaudeShopRequestSchema.safeParse({ prompt: 'milk', budgetCents: 12.5 }).success).toBe(
      false,
    );
  });
});

describe('FraudScenarioSchema', () => {
  it('accepts only the known scenarios', () => {
    expect(FraudScenarioSchema.safeParse('scam_offer').success).toBe(true);
    expect(FraudScenarioSchema.safeParse('drop_tables').success).toBe(false);
  });
});
