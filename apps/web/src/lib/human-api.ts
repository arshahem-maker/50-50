'use client';

import { publicConfig } from './config';

export class HumanApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Calls the Human API with the signed-in user's JWT. Errors are typed by the API's error code. */
export async function humanApi<T>(
  accessToken: string,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<T> {
  const { functionsUrl } = publicConfig();
  const res = await fetch(`${functionsUrl}/human-api${path}`, {
    method,
    headers: {
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
      ...extraHeaders,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: { code: string; message: string };
  } & T;
  if (!res.ok) {
    throw new HumanApiError(
      data.error?.code ?? 'INTERNAL',
      data.error?.message ?? 'Request failed',
      res.status,
    );
  }
  return data;
}
