import {
  AgentWalletError,
  CreateAgentRequestSchema,
  DecideApprovalRequestSchema,
  PolicyUpdateSchema,
  ApprovalParamsSchema,
  ManualTopupRequestSchema,
  TransferRequestSchema,
} from '@agent-wallet/core';

import { generateAgentKey, bearerToken } from '../_shared/auth.ts';
import { requestHash, requireIdempotencyKey } from '../_shared/idempotency.ts';
import { must, mapMoneyError } from '../_shared/db.ts';
import { errorResponse, json, preflight, readJson, routeOf } from '../_shared/http.ts';
import { log } from '../_shared/logger.ts';
import { adminClient, userIdFromJwt } from '../_shared/supabase.ts';
import { activateFunding, runTopup, sepaLast4 } from '../_shared/funding.ts';
import { executePurchase } from '../_shared/purchase.ts';
import { riskChecks, riskProbe, riskStatus, riskSummary } from '../_shared/risk-api.ts';
import { stripeClient } from '../_shared/stripe.ts';
import type Stripe from 'npm:stripe@23.2.0';

const FUNCTION_NAME = 'human-api';
// deno-lint-ignore no-explicit-any
type Admin = any;

/** Routes that depend on Stripe (Phase 5). They exist so the contract is complete, and return 501 until then. */
const STRIPE_ROUTES = new Set<string>();

async function requireUser(req: Request): Promise<string> {
  const jwt = bearerToken(req);
  if (jwt === null) throw new AgentWalletError('UNAUTHORIZED', 'Sign in required');
  const userId = await userIdFromJwt(jwt);
  if (userId === null) throw new AgentWalletError('UNAUTHORIZED', 'Invalid or expired session');
  return userId;
}

async function updatePolicy(admin: Admin, userId: string, req: Request): Promise<Response> {
  const body = PolicyUpdateSchema.parse(await readJson(req));
  const topup: Record<string, unknown> = {};
  if (body.topupMode !== undefined) topup.mode = body.topupMode;
  if (body.thresholdCents !== undefined) topup.threshold_cents = body.thresholdCents;
  if (body.topupAmountCents !== undefined) topup.amount_cents = body.topupAmountCents;
  if (body.maxPerDay !== undefined) topup.max_per_day = body.maxPerDay;
  if (body.unsettledCapCents !== undefined) topup.unsettled_cap_cents = body.unsettledCapCents;
  if (body.weekday !== undefined) topup.weekday = body.weekday;

  const limits: Record<string, unknown> = {};
  if (body.dailyCapCents !== undefined) limits.daily_cap_cents = body.dailyCapCents;
  if (body.silentCapCents !== undefined) limits.silent_cap_cents = body.silentCapCents;
  if (body.riskOneTap !== undefined) limits.risk_one_tap = body.riskOneTap;
  if (body.riskBlock !== undefined) limits.risk_block = body.riskBlock;

  if (Object.keys(topup).length > 0) {
    const { error } = await admin.from('topup_policies').update(topup).eq('user_id', userId);
    if (error !== null) throw new Error(`policy update: ${error.message}`);
  }
  if (Object.keys(limits).length > 0) {
    const { error } = await admin.from('spend_limits').update(limits).eq('user_id', userId);
    if (error !== null) {
      // The table also enforces one-tap <= block when only one of the two is sent.
      if (error.message.includes('spend_limits_risk_order')) {
        throw new AgentWalletError(
          'VALIDATION_FAILED',
          'The approval threshold must not be above the block threshold',
        );
      }
      throw new Error(`limits update: ${error.message}`);
    }
  }
  return json({ ok: true });
}

async function createAgent(admin: Admin, userId: string, req: Request): Promise<Response> {
  const body = CreateAgentRequestSchema.parse(await readJson(req));
  const agent = must<{ id: string }>(
    await admin.from('agents').insert({ owner_id: userId, name: body.name }).select('id').single(),
    'agent insert',
  );
  const generated = await generateAgentKey();
  const { error } = await admin.from('agent_keys').insert({
    agent_id: agent.id,
    prefix: generated.prefix,
    key_hash: generated.hash,
  });
  if (error !== null) throw new Error(`agent key insert: ${error.message}`);
  // The full key is returned exactly once. Only the prefix and hash are stored.
  return json(
    { agentId: agent.id, name: body.name, apiKey: generated.key, prefix: generated.prefix },
    201,
  );
}

async function revokeAgent(admin: Admin, userId: string, agentId: string): Promise<Response> {
  const agent = must<{ id: string }>(
    await admin.from('agents').select('id').eq('id', agentId).eq('owner_id', userId).maybeSingle(),
    'agent',
  );
  // Agent, keys and mandates are revoked in one transaction inside the function.
  const { error: revokeErr } = await admin.rpc('revoke_agent', {
    p_owner: userId,
    p_agent: agent.id,
  });
  if (revokeErr !== null) throw mapMoneyError(revokeErr);
  return json({ ok: true, agentId: agent.id, status: 'revoked' });
}

/**
 * Approve or decline a one-tap action. Approving re-runs the stored action through the same money
 * function, so limits, mandate expiry and balance are checked again at approval time.
 * The idempotency key `approval-<id>` makes a double tap execute at most once.
 */
/**
 * Atomically moves an approval from 'pending' to the decided status.
 * Returns true only for the single caller that performed the transition.
 */
async function claimApproval(
  admin: Admin,
  approvalId: string,
  status: 'approved' | 'declined',
): Promise<boolean> {
  const { data, error } = await admin
    .from('approvals')
    .update({ status, decided_at: new Date().toISOString() })
    .eq('id', approvalId)
    .eq('status', 'pending')
    .select('id');
  if (error !== null) throw error;
  return Array.isArray(data) && data.length === 1;
}

async function decideApproval(
  admin: Admin,
  userId: string,
  approvalId: string,
  req: Request,
): Promise<Response> {
  const body = DecideApprovalRequestSchema.parse(await readJson(req));
  const row = must<Record<string, unknown>>(
    await admin
      .from('approvals')
      .select('*')
      .eq('id', approvalId)
      .eq('user_id', userId)
      .maybeSingle(),
    'approval',
  );
  const expired = new Date(String(row.expires_at)).getTime() <= Date.now();
  if (row.status !== 'pending' || expired) {
    throw new AgentWalletError(
      'MANDATE_NOT_ACTIVE',
      `Approval is ${expired && row.status === 'pending' ? 'expired' : String(row.status)}`,
    );
  }

  // Claim the approval atomically: only the request that flips 'pending' wins.
  // A concurrent approve/decline sees zero rows and is rejected instead of overwriting.
  const claimed = await claimApproval(
    admin,
    approvalId,
    body.decision === 'decline' ? 'declined' : 'approved',
  );
  if (!claimed) {
    throw new AgentWalletError('MANDATE_NOT_ACTIVE', 'Approval was already decided');
  }

  if (body.decision === 'decline') {
    return json({ approvalId, status: 'declined' });
  }

  const action = row.action as Record<string, unknown>;
  const idem = `approval-${approvalId}`;
  const risk = Number(row.risk_score ?? 0);
  const reasons = (row.reason_codes as string[]) ?? [];
  let ledgerId: unknown;

  try {
    if (action.type === 'purchase') {
      const result = await executePurchase(admin, stripeClient(), {
        userId,
        agentId: String(row.agent_id),
        mandateId: String(action.mandateId),
        offerId: String(action.offerId),
        amountCents: Number(action.amountCents),
        riskScore: risk,
        reasons: reasons as never,
        decision: 'one_tap',
        idempotencyKey: idem,
      });
      ledgerId = result.ledgerId;
    } else if (action.type === 'transfer') {
      const { data, error } = await admin.rpc('wallet_transfer', {
        p_from_user: userId,
        p_to_user: action.toUserId,
        p_amount: action.amountCents,
        p_agent: row.agent_id,
        p_request: String(action.memo ?? ''),
        p_risk: risk,
        p_reasons: reasons,
        p_decision: 'one_tap',
        p_idem: idem,
      });
      if (error !== null) throw mapMoneyError(error);
      ledgerId = data;
    } else {
      throw new AgentWalletError('INTERNAL', 'Unknown approval action');
    }
  } catch (err) {
    // Execution failed: release the claim so the user can retry. The money idempotency key
    // ('approval-<id>') makes a retry safe if the money function had already committed.
    await admin
      .from('approvals')
      .update({ status: 'pending', decided_at: null })
      .eq('id', approvalId)
      .eq('status', 'approved');
    throw err;
  }

  log('info', 'approval.executed', { approvalId, type: action.type });
  return json({ approvalId, status: 'approved', ledgerId });
}

async function setupIntent(admin: Admin, userId: string): Promise<Response> {
  const stripe = stripeClient();
  const { data: existing } = await admin
    .from('funding_sources')
    .select('stripe_customer_id')
    .eq('user_id', userId)
    .not('stripe_customer_id', 'is', null)
    .limit(1)
    .maybeSingle();
  let customerId = existing?.stripe_customer_id as string | undefined;
  if (customerId === undefined) {
    const customer = await stripe.customers.create(
      { metadata: { user_id: userId } },
      { idempotencyKey: `customer-${userId}` },
    );
    customerId = customer.id;
    const { error } = await admin
      .from('funding_sources')
      .insert({ user_id: userId, stripe_customer_id: customerId, mandate_status: 'pending' });
    if (error !== null) throw new Error(`funding insert: ${error.message}`);
  }
  // Payment methods come from the Stripe dashboard settings (SEPA Direct Debit enabled there).
  const si = await stripe.setupIntents.create({
    customer: customerId,
    usage: 'off_session',
    metadata: { user_id: userId },
  } as Stripe.SetupIntentCreateParams);
  return json({ setupIntentId: si.id, clientSecret: si.client_secret, customerId });
}

async function confirmFunding(admin: Admin, userId: string, req: Request): Promise<Response> {
  const body = (await readJson(req)) as { setupIntentId?: string };
  if (typeof body.setupIntentId !== 'string' || !body.setupIntentId.startsWith('seti_')) {
    throw new AgentWalletError('VALIDATION_FAILED', 'setupIntentId is required');
  }
  const stripe = stripeClient();
  const si = await stripe.setupIntents.retrieve(body.setupIntentId);
  if (si.metadata?.user_id !== userId) {
    throw new AgentWalletError('FORBIDDEN', 'This setup intent belongs to another account');
  }
  if (si.status !== 'succeeded') {
    throw new AgentWalletError('VALIDATION_FAILED', `Setup intent is ${si.status}`);
  }
  const customerId = typeof si.customer === 'string' ? si.customer : (si.customer?.id ?? '');
  const pmId =
    typeof si.payment_method === 'string' ? si.payment_method : (si.payment_method?.id ?? '');
  const last4 = await sepaLast4(stripe, pmId);
  await activateFunding(admin, userId, customerId, pmId, last4);
  return json({ status: 'active', ibanLast4: last4 });
}

async function manualTopup(admin: Admin, userId: string, req: Request): Promise<Response> {
  const body = ManualTopupRequestSchema.parse(await readJson(req));
  const day = new Date().toISOString().slice(0, 10);
  const r = await runTopup(admin, stripeClient(), {
    userId,
    amountCents: body.amountCents,
    source: 'manual',
    dayKey: `${day}-${crypto.randomUUID()}`,
  });
  return json({ stripeRef: r.stripeRef, status: r.status }, 202);
}

/** Human-initiated transfer. Same atomic money function as the agent path, with no agent attached. */
async function humanTransfer(admin: Admin, userId: string, req: Request): Promise<Response> {
  const body = TransferRequestSchema.parse(await readJson(req));
  // Scoped to the owner: a key is only unique per account, never across tenants.
  const key = `${userId}:${requireIdempotencyKey(req)}`;
  const hash = await requestHash('human-transfer', body);
  const target = must<{ id: string }>(
    await admin.from('profiles').select('id').eq('handle', body.toHandle).maybeSingle(),
    'recipient',
  );
  const { data, error } = await admin.rpc('wallet_transfer', {
    p_from_user: userId,
    p_to_user: target.id,
    p_amount: body.amountCents,
    p_agent: null,
    p_request: body.memo,
    p_risk: 0,
    p_reasons: [],
    p_decision: 'policy',
    p_idem: key,
    p_request_hash: hash,
  });
  if (error !== null) throw mapMoneyError(error);
  return json({ ledgerId: data, status: 'settled' }, 201);
}

async function killSwitch(admin: Admin, userId: string, req: Request): Promise<Response> {
  const body = (await readJson(req)) as { revokeKeys?: boolean };
  const { error } = await admin.rpc('kill_switch', {
    p_user: userId,
    p_revoke_keys: body.revokeKeys === true,
  });
  if (error !== null) throw new Error(`kill_switch: ${error.message}`);
  return json({ ok: true, paused: true, keysRevoked: body.revokeKeys === true });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    const route = routeOf(req, FUNCTION_NAME);
    if (STRIPE_ROUTES.has(route)) {
      throw new AgentWalletError('NOT_IMPLEMENTED', 'Payments arrive in Phase 5');
    }
    const userId = await requireUser(req);
    const admin = adminClient();
    const method = req.method;

    if (method === 'PUT' && route === '/policy') return await updatePolicy(admin, userId, req);
    if (method === 'POST' && route === '/agents') return await createAgent(admin, userId, req);
    if (method === 'POST' && route === '/kill-switch') return await killSwitch(admin, userId, req);
    if (method === 'POST' && route === '/setup-intent') return await setupIntent(admin, userId);
    if (method === 'POST' && route === '/confirm-funding')
      return await confirmFunding(admin, userId, req);
    if (method === 'POST' && route === '/topup') return await manualTopup(admin, userId, req);
    if (method === 'POST' && route === '/transfers') return await humanTransfer(admin, userId, req);

    if (method === 'GET' && route === '/risk/summary') return await riskSummary(admin, userId, req);
    if (method === 'GET' && route === '/risk/checks') return await riskChecks(admin, userId, req);
    if (method === 'GET' && route === '/risk/status') return await riskStatus(admin, userId);
    if (method === 'POST' && route === '/risk/probe') return await riskProbe(admin, userId);

    const revoke = /^\/agents\/([^/]+)\/revoke$/.exec(route);
    if (method === 'POST' && revoke?.[1] !== undefined) {
      return await revokeAgent(admin, userId, revoke[1]);
    }
    const decide = /^\/approvals\/([^/]+)\/decide$/.exec(route);
    if (method === 'POST' && decide?.[1] !== undefined) {
      const { id } = ApprovalParamsSchema.parse({ id: decide[1] });
      return await decideApproval(admin, userId, id, req);
    }
    throw new AgentWalletError('NOT_FOUND', 'No such route');
  } catch (err) {
    if (!(err instanceof AgentWalletError)) {
      log('error', 'human-api.unhandled', {
        message: err instanceof Error ? err.message : String(err),
      });
    }
    return errorResponse(err);
  }
});
