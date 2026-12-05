/**
 * Agent API keys: `aw_test_<6 chars>_<43 base64url chars>` (32 random bytes).
 * Only the SHA-256 hex hash is stored. `aw_test_<6>` is the non-secret lookup prefix.
 */
export const KEY_PATTERN = /^(aw_test_[a-z0-9]{6})_([A-Za-z0-9_-]{43})$/;
const PREFIX_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function parseAgentKey(raw: string): { prefix: string; secret: string } | null {
  const match = KEY_PATTERN.exec(raw);
  if (match === null || match[1] === undefined || match[2] === undefined) {
    return null;
  }
  return { prefix: match[1], secret: match[2] };
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two hex strings. */
export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export interface GeneratedKey {
  key: string;
  prefix: string;
  hash: string;
}

/** New agent key. The full key is returned once; only prefix and hash are stored. */
export async function generateAgentKey(): Promise<GeneratedKey> {
  const prefixBytes = crypto.getRandomValues(new Uint8Array(6));
  const suffix = [...prefixBytes].map((b) => PREFIX_ALPHABET[b % PREFIX_ALPHABET.length]).join('');
  const prefix = `aw_test_${suffix}`;
  const key = `${prefix}_${base64url(crypto.getRandomValues(new Uint8Array(32)))}`;
  return { key, prefix, hash: await sha256Hex(key) };
}

export function bearerToken(req: Request): string | null {
  const header = req.headers.get('authorization');
  if (header === null) {
    return null;
  }
  return /^Bearer\s+(\S+)$/i.exec(header.trim())?.[1] ?? null;
}
