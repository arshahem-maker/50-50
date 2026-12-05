import { AgentWalletError, IDEMPOTENCY_KEY_PATTERN } from '@agent-wallet/core';

/** Stable JSON: keys sorted recursively, so equal bodies hash equally regardless of key order. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(record[k])}`)
    .join(',')}}`;
}

export async function requestHash(route: string, body: unknown): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${route}\n${stableStringify(body)}`),
  );
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Validates the Idempotency-Key header. Required on every money-moving call. */
export function requireIdempotencyKey(req: Request): string {
  const key = req.headers.get('idempotency-key');
  if (key === null || key === '') {
    throw new AgentWalletError(
      'IDEMPOTENCY_KEY_REQUIRED',
      'Idempotency-Key header is required on this call',
    );
  }
  if (!IDEMPOTENCY_KEY_PATTERN.test(key) && !/^[0-9a-f-]{36}$/i.test(key)) {
    throw new AgentWalletError(
      'VALIDATION_FAILED',
      'Idempotency-Key must be a UUID or 16–64 URL-safe characters',
    );
  }
  return key;
}
