/**
 * Who may spend through the demo agent. The demo key moves money from the demo wallet, so the marketplace
 * purchase is owner-only: the signed-in user must be the demo owner, whose id is server-only config.
 */
export type DemoAccess =
  | { ok: true }
  | { ok: false; reason: 'not-configured' | 'sign-in' | 'not-owner' };

export function demoAccess(input: {
  sessionUserId: string | null;
  demoOwnerId: string | undefined;
  demoKey: string | undefined;
}): DemoAccess {
  if (input.demoKey === undefined || input.demoKey === '' || input.demoOwnerId === undefined || input.demoOwnerId === '') {
    return { ok: false, reason: 'not-configured' };
  }
  if (input.sessionUserId === null) return { ok: false, reason: 'sign-in' };
  if (input.sessionUserId !== input.demoOwnerId) return { ok: false, reason: 'not-owner' };
  return { ok: true };
}
