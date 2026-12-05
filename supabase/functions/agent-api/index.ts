import {
  AgentWalletError,
  CreateMandateRequestSchema,
  decideTier,
  type ReasonCode,
  type RiskThresholds,
  LedgerQuerySchema,
  OffersQuerySchema,
  PurchaseRequestSchema,
  TransferRequestSchema,
  ApprovalParamsSchema,
} from '@agent-wallet/core';

import { bearerToken, parseAgentKey, sha256Hex, timingSafeEqualHex } from '../_shared/auth.ts';
import { must, mapMoneyError } from '../_shared/db.ts';
import { errorResponse, json, preflight, readJson, routeOf } from '../_shared/http.ts';
import { log } from '../_shared/logger.ts';
import { requestHash, requireIdempotencyKey } from '../_shared/idempotency.ts';
import { FixedWindowRateLimiter } from '../_shared/rate-limit.ts';
import { rankOffers, type OfferRow } from '../_shared/offers.ts';
import { scoreRisk, type RiskAssessment } from '../_shared/risk-client.ts';
import { recordRiskCheck } from '../_shared/risk-record.ts';
import { adminClient } from '../_shared/supabase.ts';
import { executePurchase } from '../_shared/purchase.ts';
import { notifyApproval } from '../_shared/push.ts';
import { stripeClient } from '../_shared/stripe.ts';

const FUNCTION_NAME = 'agent-api';
const limiter = new FixedWindowRateLimiter(60, 60_000);

// deno-lint-ignore no-explicit-any
type Admin = any; // supabase-js is untyped in this function; every query is checked by must().

interface AgentContext {
  agentId: string;
  ownerId: string;
}

/** Authenticates an agent key: prefix lookup, constant-time hash compare, revocation checks. */
async function authenticate(admin: Admin, req: Request): Promise<AgentContext> {
  const raw = bearerToken(req);
  const parsed = raw === null ? null : parseAgentKey(raw);
  if (raw === null || parsed === null) {
    throw new AgentWalletError('UNAUTHORIZED', 'Missing or malformed agent API key');
  }
  const { data, error } = await admin
    .from('agent_keys')
    .select('key_hash, revoked_at, agent_id, agents(id, owner_id, status)')
    .eq('prefix', parsed.prefix)
    .maybeSingle();
  if (error !== null) {
    throw new Error(`key lookup: ${error.message}`);
  }
  const computed = await sha256Hex(raw);
  // Compare even when the prefix is unknown, so response timing does not reveal which prefixes exist.
  const stored: string = data?.key_hash ?? '0'.repeat(64);
  const hashMatches = timingSafeEqualHex(computed, stored);
  if (data === null || !hashMatches) {
    throw new AgentWalletError('UNAUTHORIZED', 'Invalid agent API key');
  }
  if (data.revoked_at !== null) {
    throw new AgentWalletError('UNAUTHORIZED', 'This API key has been revoked');
  }
  const agent = data.agents as { id: string; owner_id: string; status: string };
  if (agent.status !== 'active') {
    throw new AgentWalletError('FORBIDDEN', 'This agent has been revoked');
  }
  await admin.from('agents').update({ last_seen_at: new Date().toISOString() }).eq('id', agent.id);
  return { agentId: agent.id, ownerId: agent.owner_id };
}

async function dailySpent(admin: Admin, ownerId: string): Promise<number> {
  const { data, error } = await admin.rpc('daily_spent', { p_user: ownerId });
  if (error !== null) {
    throw new Error(`daily_spent: ${error.message}`);
  }
  return Number(data);
}

async function limits(
  admin: Admin,
  ownerId: string,
): Promise<{
  dailyCap: number;
  silentCap: number;
  paused: boolean;
  thresholds: RiskThresholds;
}> {
  const row = must<{
    daily_cap_cents: number;
    silent_cap_cents: number;
    paused: boolean;
    risk_one_tap: number;
    risk_block: number;
  }>(
    await admin
      .from('spend_limits')
      .select('daily_cap_cents, silent_cap_cents, paused, risk_one_tap, risk_block')
      .eq('user_id', ownerId)
      .maybeSingle(),
    'spend limits',
  );
  return {
    dailyCap: Number(row.daily_cap_cents),
    silentCap: Number(row.silent_cap_cents),
    paused: row.paused,
    // The user's own thresholds (Risk & autonomy page); the columns default to 0.35 and 0.80.
    thresholds: { riskOneTap: Number(row.risk_one_tap), riskBlock: Number(row.risk_block) },
  };
}

/** Behaviour signals for the risk model, computed from the owner's own ledger. */
async function recentStats(admin: Admin, ownerId: string) {
  const since24h = new Date(Date.now() - 24 * 3600_000).toISOString();
  const since10m = new Date(Date.now() - 600_000).toISOString();
  const { data: day, error: e1 } = await admin
    .from('ledger_entries')
    .select('amount_cents')
    .eq('user_id', ownerId)
    .in('kind', ['purchase', 'transfer_out'])
    .eq('status', 'settled')
    .gte('created_at', since24h);
  if (e1 !== null) throw new Error(`recent 24h: ${e1.message}`);
  const { data: recent10, error: e2 } = await admin
    .from('ledger_entries')
    .select('id')
    .eq('user_id', ownerId)
    .in('kind', ['purchase', 'transfer_out'])
    .gte('created_at', since10m);
  if (e2 !== null) throw new Error(`recent 10m: ${e2.message}`);
  const { data: history, error: e3 } = await admin
    .from('ledger_entries')
    .select('amount_cents')
    .eq('user_id', ownerId)
    .eq('kind', 'purchase')
    .eq('status', 'settled')
    .order('created_at', { ascending: false })
    .limit(30);
  if (e3 !== null) throw new Error(`history: ${e3.message}`);
  const dayRows = (day ?? []) as { amount_cents: number }[];
  const hist = (history ?? []) as { amount_cents: number }[];
  const avg =
    hist.length === 0 ? 0 : Math.round(hist.reduce((s, r) => s + -r.amount_cents, 0) / hist.length);
  return {
    count24h: dayRows.length,
    sum24hCents: dayRows.reduce((s, r) => s + -r.amount_cents, 0),
    avgTicketCents: avg,
    count10min: (recent10 ?? []).length,
  };
}

function uniqueReasons(...lists: string[][]): ReasonCode[] {
  return [...new Set(lists.flat())] as ReasonCode[];
}

/** Records a blocked attempt for the audit trail. Status 'failed' keeps it out of the daily spend total. */
async function recordBlocked(admin: Admin, row: Record<string, unknown>): Promise<void> {
  const { error } = await admin.rpc('agent_record_blocked', {
    p_user: row.user_id,
    p_agent: row.agent_id,
    p_kind: row.kind,
    p_amount: row.amount_cents,
    p_label: row.counterparty_label,
    p_mandate: row.mandate_id ?? null,
    p_request: row.request_text,
    p_risk: row.risk_score,
    p_reasons: row.reason_codes,
  });
  if (error !== null) {
    log('error', 'ledger.blocked_insert_failed', { message: error.message });
  }
}

/** Reserves an idempotency key before a multi-step write. A second caller gets a conflict instead of a second write. */
async function claimKey(admin: Admin, key: string, agentId: string, hash: string): Promise<void> {
  const { error } = await admin
    .from('idempotency_keys')
    .insert({ key, agent_id: agentId, response: { pending: true }, request_hash: hash });
  if (error !== null) {
    if (error.code === '23505') {
      throw new AgentWalletError(
        'IDEMPOTENCY_CONFLICT',
        'Idempotency-Key is already in use; wait for the first request or use a new key',
      );
    }
    throw new Error(`idempotency claim: ${error.message}`);
  }
}

/** Releases a claim when the guarded step fails, so the caller can retry with the same key. */
async function withClaimRelease<T>(admin: Admin, key: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    await admin.from('idempotency_keys').delete().eq('key', key);
    throw err;
  }
}

/** Returns a stored idempotent response, or null if the key is new. Throws 409 for a reused key with a different body. */
async function replayIfKnown(admin: Admin, key: string, agentId: string, hash: string) {
  const { data, error } = await admin
    .from('idempotency_keys')
    .select('*')
    .eq('key', key)
    .maybeSingle();
  if (error !== null) throw new Error(`idempotency lookup: ${error.message}`);
  if (data === null) return null;
  if (data.agent_id !== agentId || (data.request_hash !== null && data.request_hash !== hash)) {
    throw new AgentWalletError(
      'IDEMPOTENCY_CONFLICT',
      'Idempotency-Key was already used with a different request',
    );
  }
  if (data.response.pending === true) {
    throw new AgentWalletError(
      'IDEMPOTENCY_CONFLICT',
      'The first request with this key is still in progress',
    );
  }
  if (data.response.failed === true) {
    throw new AgentWalletError(
      'IDEMPOTENCY_CONFLICT',
      'The previous attempt with this key failed; use a new key',
    );
  }
  if (data.response.ledger_id !== undefined) {
    return json({ ledgerId: data.response.ledger_id, replayed: true }, 200);
  }
  return json({ approvalId: data.response.approval_id, status: 'pending', replayed: true }, 202);
}

async function purchase(admin: Admin, ctx: AgentContext, req: Request): Promise<Response> {
  const raw = await readJson(req);
  const body = PurchaseRequestSchema.parse(raw);
  // Scoped to the owner: a key is only unique per account, never across tenants.
  const key = `${ctx.ownerId}:${requireIdempotencyKey(req)}`;
  // Hash the raw body, so any difference (including fields the schema strips) is a conflict.
  const hash = await requestHash('purchase', raw);
  const replay = await replayIfKnown(admin, key, ctx.agentId, hash);
  if (replay !== null) return replay;

  const mandate = must<Record<string, unknown>>(
    await admin.from('mandates').select('*').eq('id', body.mandateId).maybeSingle(),
    'mandate',
  );
  if (mandate.agent_id !== ctx.agentId) {
    throw new AgentWalletError('MANDATE_NOT_FOUND', 'Mandate not found');
  }
  const offer = must<Record<string, unknown>>(
    await admin
      .from('offers')
      .select(
        'id, title, description, price_cents, active, merchant_id, merchants(name, category, verified, trust_score)',
      )
      .eq('id', body.offerId)
      .maybeSingle(),
    'offer',
  );
  if (offer.active !== true) {
    throw new AgentWalletError('OFFER_NOT_FOUND', 'Offer not found or inactive');
  }
  const merchant = offer.merchants as {
    name: string;
    category: string;
    verified: boolean;
    trust_score: number;
  };
  const amount = Number(offer.price_cents);
  const now = Date.now();
  const withinMandate =
    mandate.status === 'active' &&
    new Date(String(mandate.expires_at)).getTime() > now &&
    amount <= Number(mandate.max_cents) &&
    (mandate.merchant_id === null || mandate.merchant_id === offer.merchant_id) &&
    (mandate.category === null || mandate.category === merchant.category);

  const lim = await limits(admin, ctx.ownerId);
  const spent = await dailySpent(admin, ctx.ownerId);
  const risk: RiskAssessment = await scoreRisk({
    userId: ctx.ownerId,
    agentId: ctx.agentId,
    action: 'purchase',
    amountCents: amount,
    currency: 'EUR',
    merchantId: String(offer.merchant_id),
    intentText: `${String(mandate.intent_text)} ${String(offer.description)}`,
    recent: await recentStats(admin, ctx.ownerId),
    context: { merchantVerified: merchant.verified },
  });
  const decision = decideTier({
    amount,
    riskScore: risk.score,
    kind: 'purchase',
    merchantVerified: merchant.verified,
    withinMandate,
    dailySpent: spent,
    dailyCap: lim.dailyCap,
    silentCap: lim.silentCap,
    paused: lim.paused,
    thresholds: lim.thresholds,
  });
  await recordRiskCheck(admin, {
    userId: ctx.ownerId,
    agentId: ctx.agentId,
    action: 'purchase',
    amountCents: amount,
    merchantId: String(offer.merchant_id),
    assessment: risk,
    decision: decision.tier,
  });
  const reasons = uniqueReasons(decision.reasons, risk.reasons as ReasonCode[]);
  log('info', 'purchase.decided', {
    tier: decision.tier,
    riskScore: risk.score,
    riskSource: risk.source,
  });

  if (decision.tier === 'blocked') {
    await recordBlocked(admin, {
      user_id: ctx.ownerId,
      agent_id: ctx.agentId,
      kind: 'purchase',
      amount_cents: -amount,
      counterparty_label: String(offer.title),
      mandate_id: body.mandateId,
      request_text: String(mandate.intent_text),
      risk_score: risk.score,
      reason_codes: reasons,
    });
    return json(
      {
        error: {
          code: decision.reasons[0],
          message: 'Blocked by platform policy',
          details: { reasons },
        },
      },
      403,
    );
  }

  if (decision.tier === 'one_tap') {
    await claimKey(admin, key, ctx.agentId, hash);
    return withClaimRelease(admin, key, async () => {
      const approval = must<{ id: string }>(
        await admin
          .from('approvals')
          .insert({
            user_id: ctx.ownerId,
            agent_id: ctx.agentId,
            action: {
              type: 'purchase',
              mandateId: body.mandateId,
              offerId: body.offerId,
              amountCents: amount,
              merchantName: merchant.name,
            },
            reason_codes: reasons,
            risk_score: risk.score,
          })
          .select('id')
          .single(),
        'approval insert',
      );
      const { error } = await admin
        .from('idempotency_keys')
        .update({ response: { approval_id: approval.id } })
        .eq('key', key);
      if (error !== null) throw new Error(`idempotency update: ${error.message}`);
      await notifyApproval(
        admin,
        ctx.ownerId,
        approval.id,
        `${merchant.name} · ${(amount / 100).toFixed(2)} EUR`,
      );
      return json({ approvalId: approval.id, status: 'pending', reasons }, 202);
    });
  }

  const result = await executePurchase(admin, stripeClient(), {
    userId: ctx.ownerId,
    agentId: ctx.agentId,
    mandateId: body.mandateId,
    offerId: body.offerId,
    amountCents: amount,
    riskScore: risk.score,
    reasons,
    decision: 'silent',
    idempotencyKey: key,
    requestHash: hash,
  });
  return json(
    { ledgerId: result.ledgerId, status: 'settled', paymentPath: result.path, reasons },
    201,
  );
}

async function transfer(admin: Admin, ctx: AgentContext, req: Request): Promise<Response> {
  const raw = await readJson(req);
  const body = TransferRequestSchema.parse(raw);
  // Scoped to the owner: a key is only unique per account, never across tenants.
  const key = `${ctx.ownerId}:${requireIdempotencyKey(req)}`;
  // Hash the raw body, so any difference (including fields the schema strips) is a conflict.
  const hash = await requestHash('transfer', raw);
  const replay = await replayIfKnown(admin, key, ctx.agentId, hash);
  if (replay !== null) return replay;

  const target = must<{ id: string; handle: string }>(
    await admin.from('profiles').select('id, handle').eq('handle', body.toHandle).maybeSingle(),
    'recipient',
  );
  if (target.id === ctx.ownerId) {
    throw new AgentWalletError('SELF_TRANSFER', 'You cannot send money to yourself');
  }
  const cp = (
    await admin
      .from('counterparties')
      .select('trust, silent_limit_cents')
      .eq('owner_id', ctx.ownerId)
      .eq('target_user_id', target.id)
      .maybeSingle()
  ).data as { trust: 'trusted' | 'known' | 'new'; silent_limit_cents: number | null } | null;
  const trust = cp?.trust ?? 'new';
  const amount = body.amountCents;

  const lim = await limits(admin, ctx.ownerId);
  const spent = await dailySpent(admin, ctx.ownerId);
  const risk = await scoreRisk({
    userId: ctx.ownerId,
    agentId: ctx.agentId,
    action: 'transfer',
    amountCents: amount,
    currency: 'EUR',
    counterpartyUserId: target.id,
    intentText: body.memo,
    recent: await recentStats(admin, ctx.ownerId),
    context: { counterpartyNew: trust === 'new' },
  });
  const decision = decideTier({
    amount,
    riskScore: risk.score,
    kind: 'transfer',
    counterpartyTrust: trust,
    counterpartySilentLimit: cp?.silent_limit_cents ?? null,
    dailySpent: spent,
    dailyCap: lim.dailyCap,
    silentCap: lim.silentCap,
    paused: lim.paused,
    thresholds: lim.thresholds,
  });
  await recordRiskCheck(admin, {
    userId: ctx.ownerId,
    agentId: ctx.agentId,
    action: 'transfer',
    amountCents: amount,
    counterpartyUserId: target.id,
    assessment: risk,
    decision: decision.tier,
  });
  const reasons = uniqueReasons(decision.reasons, risk.reasons as ReasonCode[]);

  if (decision.tier === 'blocked') {
    await recordBlocked(admin, {
      user_id: ctx.ownerId,
      agent_id: ctx.agentId,
      kind: 'transfer_out',
      amount_cents: -amount,
      counterparty_label: `@${target.handle}`,
      request_text: body.memo,
      risk_score: risk.score,
      reason_codes: reasons,
    });
    return json(
      {
        error: {
          code: decision.reasons[0],
          message: 'Blocked by platform policy',
          details: { reasons },
        },
      },
      403,
    );
  }

  if (decision.tier === 'one_tap') {
    await claimKey(admin, key, ctx.agentId, hash);
    return withClaimRelease(admin, key, async () => {
      const approval = must<{ id: string }>(
        await admin
          .from('approvals')
          .insert({
            user_id: ctx.ownerId,
            agent_id: ctx.agentId,
            action: {
              type: 'transfer',
              toUserId: target.id,
              toHandle: target.handle,
              amountCents: amount,
              memo: body.memo,
            },
            reason_codes: reasons,
            risk_score: risk.score,
          })
          .select('id')
          .single(),
        'approval insert',
      );
      const { error } = await admin
        .from('idempotency_keys')
        .update({ response: { approval_id: approval.id } })
        .eq('key', key);
      if (error !== null) throw new Error(`idempotency update: ${error.message}`);
      await notifyApproval(
        admin,
        ctx.ownerId,
        approval.id,
        `Send ${(amount / 100).toFixed(2)} EUR to @${target.handle}`,
      );
      return json({ approvalId: approval.id, status: 'pending', reasons }, 202);
    });
  }

  const { data, error } = await admin.rpc('wallet_transfer', {
    p_from_user: ctx.ownerId,
    p_to_user: target.id,
    p_amount: amount,
    p_agent: ctx.agentId,
    p_request: body.memo,
    p_risk: risk.score,
    p_reasons: reasons,
    p_decision: 'silent',
    p_idem: key,
    p_request_hash: hash,
  });
  if (error !== null) throw mapMoneyError(error);
  return json({ ledgerId: data, status: 'settled', reasons }, 201);
}

async function balance(admin: Admin, ctx: AgentContext): Promise<Response> {
  const wallet = must<{ balance_cents: number; pending_cents: number }>(
    await admin
      .from('wallets')
      .select('balance_cents, pending_cents')
      .eq('user_id', ctx.ownerId)
      .maybeSingle(),
    'wallet',
  );
  const lim = await limits(admin, ctx.ownerId);
  return json({
    balanceCents: Number(wallet.balance_cents),
    pendingCents: Number(wallet.pending_cents),
    dailySpentCents: await dailySpent(admin, ctx.ownerId),
    dailyCapCents: lim.dailyCap,
    paused: lim.paused,
  });
}

async function offers(admin: Admin, ctx: AgentContext, url: URL): Promise<Response> {
  const q = OffersQuerySchema.parse(Object.fromEntries(url.searchParams));
  const lim = await limits(admin, ctx.ownerId);
  const spent = await dailySpent(admin, ctx.ownerId);
  const withinCap = Math.max(0, Math.min(lim.silentCap, lim.dailyCap - spent));
  const { data, error } = await admin
    .from('offers')
    .select(
      'id, title, description, price_cents, intent_tags, merchant_id, merchants(name, verified, trust_score)',
    )
    .eq('active', true)
    .limit(200);
  if (error !== null) throw new Error(`offers: ${error.message}`);
  const rows = (data ?? []).map((o: Record<string, unknown>) => ({
    ...o,
    merchant: o.merchants,
  })) as unknown as OfferRow[];
  return json({ offers: rankOffers(rows, q.intent, withinCap, q.limit) });
}

async function createMandate(admin: Admin, ctx: AgentContext, req: Request): Promise<Response> {
  const body = CreateMandateRequestSchema.parse(await readJson(req));
  const expiresAt = new Date(Date.now() + body.ttlSeconds * 1000).toISOString();
  const { data: mandateId, error } = await admin.rpc('agent_create_mandate', {
    p_user: ctx.ownerId,
    p_agent: ctx.agentId,
    p_intent: body.intentText,
    p_max: body.maxCents,
    p_merchant: body.merchantId ?? null,
    p_category: body.category ?? null,
    p_expires: expiresAt,
  });
  if (error !== null) throw mapMoneyError(error);
  return json(
    {
      mandateId: mandateId as string,
      maxCents: body.maxCents,
      expiresAt,
      category: body.category ?? null,
    },
    201,
  );
}

async function approval(admin: Admin, ctx: AgentContext, id: string): Promise<Response> {
  const row = must<Record<string, unknown>>(
    await admin.from('approvals').select('*').eq('id', id).eq('user_id', ctx.ownerId).maybeSingle(),
    'approval',
  );
  const expired =
    row.status === 'pending' && new Date(String(row.expires_at)).getTime() <= Date.now();
  return json({
    id: row.id,
    status: expired ? 'expired' : row.status,
    reasonCodes: row.reason_codes,
    riskScore: row.risk_score,
    expiresAt: row.expires_at,
    decidedAt: row.decided_at,
  });
}

async function ledger(admin: Admin, ctx: AgentContext, url: URL): Promise<Response> {
  const q = LedgerQuerySchema.parse(Object.fromEntries(url.searchParams));
  let query = admin
    .from('ledger_entries')
    .select(
      'id, kind, amount_cents, counterparty_label, decision, status, reason_codes, created_at',
    )
    .eq('user_id', ctx.ownerId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(q.limit + 1);
  if (q.cursor !== undefined) {
    const [at, id] = atob(q.cursor).split('|');
    if (!at || !id) throw new AgentWalletError('VALIDATION_FAILED', 'Invalid cursor');
    query = query.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${id})`);
  }
  const { data, error } = await query;
  if (error !== null) throw new Error(`ledger: ${error.message}`);
  const rows = (data ?? []) as Record<string, unknown>[];
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  const nextCursor =
    rows.length > q.limit && last ? btoa(`${String(last.created_at)}|${String(last.id)}`) : null;
  return json({
    entries: page.map((r) => ({
      id: r.id,
      kind: r.kind,
      amountCents: Number(r.amount_cents),
      counterparty: r.counterparty_label,
      decision: r.decision,
      status: r.status,
      reasonCodes: r.reason_codes,
      createdAt: r.created_at,
    })),
    nextCursor,
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    const admin = adminClient();
    const ctx = await authenticate(admin, req);
    const rawKey = bearerToken(req) ?? 'none';
    const rate = limiter.check(rawKey.slice(0, 16));
    if (!rate.allowed) {
      return errorResponse(new AgentWalletError('RATE_LIMITED', 'Too many requests'), {
        'retry-after': String(rate.retryAfterSeconds),
      });
    }

    const url = new URL(req.url);
    const route = routeOf(req, FUNCTION_NAME);
    const method = req.method;

    if (method === 'GET' && route === '/v1/balance') return await balance(admin, ctx);
    if (method === 'GET' && route === '/v1/offers') return await offers(admin, ctx, url);
    if (method === 'POST' && route === '/v1/mandates') return await createMandate(admin, ctx, req);
    if (method === 'POST' && route === '/v1/purchases') return await purchase(admin, ctx, req);
    if (method === 'POST' && route === '/v1/transfers') return await transfer(admin, ctx, req);
    if (method === 'GET' && route === '/v1/ledger') return await ledger(admin, ctx, url);
    const approvalMatch = /^\/v1\/approvals\/([^/]+)$/.exec(route);
    if (method === 'GET' && approvalMatch?.[1] !== undefined) {
      const { id } = ApprovalParamsSchema.parse({ id: approvalMatch[1] });
      return await approval(admin, ctx, id);
    }
    throw new AgentWalletError('NOT_FOUND', 'No such route');
  } catch (err) {
    if (!(err instanceof AgentWalletError)) {
      log('error', 'agent-api.unhandled', {
        message: err instanceof Error ? err.message : String(err),
      });
    }
    return errorResponse(err);
  }
});
