import { AgentWalletError } from '@agent-wallet/core';

/** Agent API client. Every money call carries an Idempotency-Key. The API key is never logged. */
export interface ApiConfig {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
}

export interface ApiResult<T> {
  status: number;
  body: T;
}

export class AgentApi {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: ApiConfig) {
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  async request<T>(
    method: 'GET' | 'POST',
    path: string,
    opts: { body?: unknown; idempotencyKey?: string } = {},
  ): Promise<ApiResult<T>> {
    const headers: Record<string, string> = { authorization: `Bearer ${this.config.apiKey}` };
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    if (opts.idempotencyKey !== undefined) headers['idempotency-key'] = opts.idempotencyKey;
    const res = await this.fetchImpl(`${this.config.baseUrl}${path}`, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    const text = await res.text();
    const body = (text === '' ? {} : JSON.parse(text)) as T & {
      error?: { code: string; message: string; details?: unknown };
    };
    if (res.status >= 400 && res.status !== 403 && res.status !== 202) {
      const code = body.error?.code ?? 'INTERNAL';
      throw new AgentWalletError(
        code as never,
        body.error?.message ?? `Request failed (${String(res.status)})`,
        body.error?.details as Record<string, unknown> | undefined,
      );
    }
    return { status: res.status, body };
  }
}
