import { AgentWalletError } from '@agent-wallet/core';
import { ZodError } from 'zod';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, idempotency-key',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
};

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...CORS_HEADERS, ...headers },
  });
}

export function errorResponse(err: unknown, headers: Record<string, string> = {}): Response {
  if (err instanceof AgentWalletError) {
    return json(err.toJSON(), err.status, headers);
  }
  if (err instanceof ZodError) {
    const wrapped = new AgentWalletError('VALIDATION_FAILED', 'Request validation failed', {
      issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return json(wrapped.toJSON(), wrapped.status, headers);
  }
  return json({ error: { code: 'INTERNAL', message: 'Internal error' } }, 500, headers);
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

/** Parses a JSON body, turning malformed JSON into a typed validation error. */
export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.trim() === '') {
    return {};
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AgentWalletError('VALIDATION_FAILED', 'Request body must be valid JSON');
  }
}

/** Strips the function name from the path so routes match as "/v1/balance" etc. */
export function routeOf(req: Request, functionName: string): string {
  const path = new URL(req.url).pathname;
  const idx = path.indexOf(`/${functionName}`);
  const rest = idx === -1 ? path : path.slice(idx + functionName.length + 1);
  return rest.replace(/\/+$/, '') || '/';
}
