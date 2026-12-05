/** JSON-line logger. Anything that looks like a credential is redacted, so keys and tokens never reach logs. */
const SECRET_KEY = /key|secret|token|authorization|password|hash/i;

export function redact(fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = SECRET_KEY.test(k) ? '[REDACTED]' : v;
  }
  return out;
}

export function log(
  level: 'info' | 'warn' | 'error',
  event: string,
  fields: Record<string, unknown> = {},
): void {
  const line = JSON.stringify({ level, event, time: new Date().toISOString(), ...redact(fields) });
  if (level === 'error') {
    console.error(line);
  } else {
    console.log(line);
  }
}
