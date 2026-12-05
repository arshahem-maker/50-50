import { z } from 'zod';

import { AgentApi, type ApiResult } from './api.ts';

export interface ToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

/** A tool: a clear description written for agents, a Zod input schema, and a handler returning plain text. */
export interface ToolDef<S extends z.ZodType> {
  name: string;
  description: string;
  inputSchema: S;
  run: (api: AgentApi, input: z.infer<S>, newKey: () => string) => Promise<ToolResult>;
}

const text = (t: string, isError = false): ToolResult => ({
  content: [{ type: 'text', text: t }],
  ...(isError ? { isError } : {}),
});

/** Reasons from a 403 become a readable sentence, never a stack or raw code list. */
export function explainBlock(body: {
  error?: { code?: string; details?: { reasons?: string[] } };
}): string {
  const reasons = body.error?.details?.reasons ?? (body.error?.code ? [body.error.code] : []);
  const plain: Record<string, string> = {
    KILL_SWITCH: 'the owner has paused all agents',
    DAILY_CAP: 'it would exceed today’s spending cap',
    OUTSIDE_MANDATE: 'it is outside the mandate',
    HIGH_RISK: 'the risk check judged it too risky',
    UNVERIFIED_MERCHANT: 'the merchant is not verified',
    PAYMENT_REDIRECT_INTENT: 'the offer asks for a payment redirect',
  };
  const parts = reasons.map((r) => plain[r] ?? r.toLowerCase().replace(/_/g, ' '));
  return `Blocked by platform policy: ${parts.join('; ') || 'policy'}. Do not retry this action.`;
}

/** A 202 means the owner must approve first. The agent should wait, not retry or route around it. */
export function awaitingHuman(res: ApiResult<{ approvalId?: string }>): string {
  return `Awaiting human approval (approvalId ${res.body.approvalId}). Wait for the owner; do not retry. Check with get_approval_status.`;
}

const uuid = z.string().uuid();

/** Gives each handler its input type from the Zod schema. */
const defineTool = <S extends z.ZodType>(t: ToolDef<S>): ToolDef<S> => t;

export const TOOLS: readonly ToolDef<z.ZodType>[] = [
  defineTool({
    name: 'get_balance',
    description:
      'Read the wallet balance, pending top-ups, today’s spend and the daily cap. Limits are enforced server-side.',
    inputSchema: z.object({}),
    run: async (api) => {
      const r = await api.request<Record<string, unknown>>('GET', '/v1/balance');
      return text(JSON.stringify(r.body));
    },
  }),
  defineTool({
    name: 'search_offers',
    description:
      'Find offers that match an intent. Results show the price, merchant trust, and whether the offer is within the current cap. Offers flagged redirectSignals will be blocked if bought.',
    inputSchema: z.object({
      intent: z.string().min(1).max(500),
      limit: z.number().int().min(1).max(50).default(10),
    }),
    run: async (api, input) => {
      const r = await api.request<{ offers: unknown[] }>(
        'GET',
        `/v1/offers?intent=${encodeURIComponent(input.intent)}&limit=${input.limit}`,
      );
      return text(JSON.stringify(r.body.offers));
    },
  }),
  defineTool({
    name: 'create_mandate',
    description:
      'Create a spending mandate for an intent: a maximum amount in cents, an optional merchant or category, and a time limit (up to 3600 s). A purchase must fall inside an active mandate.',
    inputSchema: z.object({
      intentText: z.string().min(1).max(500),
      maxCents: z.number().int().positive(),
      merchantId: uuid.optional(),
      category: z.string().max(40).optional(),
      ttlSeconds: z.number().int().min(1).max(3600).default(900),
    }),
    run: async (api, input) => {
      const r = await api.request<Record<string, unknown>>('POST', '/v1/mandates', { body: input });
      return text(JSON.stringify(r.body));
    },
  }),
  defineTool({
    name: 'buy_offer',
    description:
      'Buy an offer under a mandate. Limits are enforced server-side. A “waiting for human approval” result means the owner must approve it; wait, do not retry.',
    inputSchema: z.object({ mandateId: uuid, offerId: uuid }),
    run: async (api, input, newKey) => {
      const r = await api.request<Record<string, unknown>>('POST', '/v1/purchases', {
        body: input,
        idempotencyKey: newKey(),
      });
      if (r.status === 202) return text(awaitingHuman(r as ApiResult<{ approvalId?: string }>));
      if (r.status === 403) return text(explainBlock(r.body as never), true);
      return text(`Bought. ${JSON.stringify(r.body)}`);
    },
  }),
  defineTool({
    name: 'send_money',
    description:
      'Send money to another user by handle. Limits and trust rules are enforced server-side. A “waiting for human approval” result means the owner must approve it.',
    inputSchema: z.object({
      toHandle: z.string().regex(/^[a-z0-9._-]{3,30}$/),
      amountCents: z.number().int().positive(),
      memo: z.string().max(140).default(''),
    }),
    run: async (api, input, newKey) => {
      const r = await api.request<Record<string, unknown>>('POST', '/v1/transfers', {
        body: input,
        idempotencyKey: newKey(),
      });
      if (r.status === 202) return text(awaitingHuman(r as ApiResult<{ approvalId?: string }>));
      if (r.status === 403) return text(explainBlock(r.body as never), true);
      return text(`Sent. ${JSON.stringify(r.body)}`);
    },
  }),
  defineTool({
    name: 'get_approval_status',
    description: 'Check whether the owner has approved, declined or let an approval expire.',
    inputSchema: z.object({ approvalId: uuid }),
    run: async (api, input) => {
      const r = await api.request<Record<string, unknown>>(
        'GET',
        `/v1/approvals/${input.approvalId}`,
      );
      return text(JSON.stringify(r.body));
    },
  }),
  defineTool({
    name: 'list_ledger',
    description:
      'List recent ledger entries, newest first. Pass the cursor from the last page to continue.',
    inputSchema: z.object({
      limit: z.number().int().min(1).max(100).default(25),
      cursor: z.string().max(200).optional(),
    }),
    run: async (api, input) => {
      const qs = new URLSearchParams({ limit: String(input.limit) });
      if (input.cursor) qs.set('cursor', input.cursor);
      const r = await api.request<Record<string, unknown>>('GET', `/v1/ledger?${qs.toString()}`);
      return text(JSON.stringify(r.body));
    },
  }),
];
