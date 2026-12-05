import { log } from './logger.ts';

/**
 * Expo push delivery (MASTER §3.10). Batched, with DeviceNotRegistered handled by deleting the stale token.
 * Push is best-effort: a failed push never fails the approval that triggered it.
 */
export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
}

export async function sendExpoPush(
  // deno-lint-ignore no-explicit-any
  admin: any,
  messages: PushMessage[],
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  if (messages.length === 0) return;
  try {
    const res = await fetchImpl('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(messages),
    });
    const body = (await res.json()) as {
      data?: { status: string; details?: { error?: string } }[];
    };
    const tickets = body.data ?? [];
    for (let i = 0; i < tickets.length; i++) {
      if (tickets[i]?.details?.error === 'DeviceNotRegistered') {
        await admin.from('push_tokens').delete().eq('token', messages[i].to);
      }
    }
  } catch (err) {
    log('warn', 'push.failed', { message: err instanceof Error ? err.message : String(err) });
  }
}

/** Pushes a new approval to every registered device of its owner. */
export async function notifyApproval(
  admin: unknown,
  userId: string,
  approvalId: string,
  title: string,
): Promise<void> {
  // deno-lint-ignore no-explicit-any
  const db = admin as any;
  const { data } = await db.from('push_tokens').select('token').eq('user_id', userId);
  const messages: PushMessage[] = ((data ?? []) as { token: string }[]).map((t) => ({
    to: t.token,
    title: 'Approval needed',
    body: title,
    data: { url: `agentwallet://approvals/${approvalId}` },
  }));
  await sendExpoPush(db, messages);
}
