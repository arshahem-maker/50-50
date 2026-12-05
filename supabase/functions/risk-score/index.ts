import { RiskRequestSchema } from '@agent-wallet/core';

import { bearerToken } from '../_shared/auth.ts';
import { errorResponse, json, preflight, readJson } from '../_shared/http.ts';
import { requireEnv } from '../_shared/env.ts';
import { scoreRisk } from '../_shared/risk-client.ts';
import { AgentWalletError } from '@agent-wallet/core';

/**
 * Internal risk endpoint. Callable only with the service-role key. Agent API and Human API call
 * scoreRisk() directly (no HTTP hop); this route exists for debugging and for remote model testing.
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return preflight();
  }
  try {
    if (req.method !== 'POST') {
      throw new AgentWalletError('NOT_FOUND', 'Use POST');
    }
    if (bearerToken(req) !== requireEnv('SUPABASE_SERVICE_ROLE_KEY')) {
      throw new AgentWalletError('UNAUTHORIZED', 'Service role required');
    }
    const parsed = RiskRequestSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      throw new AgentWalletError('VALIDATION_FAILED', 'Invalid risk request', {
        issues: parsed.error.issues,
      });
    }
    const { source: _source, ...response } = await scoreRisk(parsed.data);
    return json(response);
  } catch (err) {
    return errorResponse(err);
  }
});
