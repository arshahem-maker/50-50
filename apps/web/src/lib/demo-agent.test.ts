import { describe, expect, it } from 'vitest';

import { demoAccess } from './demo-agent';

const OWNER = '11111111-1111-4111-8111-111111111111';
const KEY = 'aw_test_abc123';

describe('demoAccess', () => {
  it('is not configured without the key or the owner id', () => {
    expect(demoAccess({ sessionUserId: OWNER, demoOwnerId: OWNER, demoKey: undefined })).toEqual({ ok: false, reason: 'not-configured' });
    expect(demoAccess({ sessionUserId: OWNER, demoOwnerId: undefined, demoKey: KEY })).toEqual({ ok: false, reason: 'not-configured' });
  });

  it('refuses anonymous visitors', () => {
    expect(demoAccess({ sessionUserId: null, demoOwnerId: OWNER, demoKey: KEY })).toEqual({ ok: false, reason: 'sign-in' });
  });

  it('refuses any signed-in user who is not the demo owner', () => {
    expect(demoAccess({ sessionUserId: '22222222-2222-4222-8222-222222222222', demoOwnerId: OWNER, demoKey: KEY })).toEqual({ ok: false, reason: 'not-owner' });
  });

  it('allows only the demo owner', () => {
    expect(demoAccess({ sessionUserId: OWNER, demoOwnerId: OWNER, demoKey: KEY })).toEqual({ ok: true });
  });
});
