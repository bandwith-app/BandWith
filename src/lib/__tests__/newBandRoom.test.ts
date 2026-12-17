import { describe, it, expect, vi } from 'vitest';
import { freeBandLimitHit } from '../newBandRoom';
import type { Entitlements } from '../plans';

/**
 * UX audit 12-15 E-9: an admin who already runs the Free bands the plan allows
 * sees "No room for another Free band" before the New band form, not after it.
 */
const ent = (plan: Entitlements['plan'], over: Partial<Entitlements> = {}): Entitlements => ({
  enforced: true,
  plan,
  source: null,
  status: null,
  trialEndsAt: null,
  grantUntil: null,
  isPayer: false,
  isAdmin: true,
  limits: { bands_as_admin: 2 },
  usage: {},
  checkout: false,
  notice: null,
  ...over,
} as Entitlements);

const bands = [
  { id: 'a', user_role: 'admin' },
  { id: 'b', user_role: 'admin' },
  { id: 'c', user_role: 'member' },
];

describe('freeBandLimitHit', () => {
  it('two Free bands as admin, limit 2: the limit prompt, with the real numbers', async () => {
    const plans: Record<string, Entitlements> = { a: ent('free'), b: ent('free'), c: ent('free') };
    const fetchPlan = vi.fn(async (id: string) => plans[id]);
    expect(await freeBandLimitHit(bands, fetchPlan)).toEqual({ key: 'bands_as_admin', used: 2, limit: 2 });
    // A band where the person is only a member never counts.
    expect(fetchPlan).not.toHaveBeenCalledWith('c');
  });

  it('a Pro band does not count: room for one more Free band', async () => {
    const plans: Record<string, Entitlements> = { a: ent('free'), b: ent('pro', { limits: { bands_as_admin: null } }) };
    expect(await freeBandLimitHit(bands, async (id) => plans[id])).toBeNull();
  });

  it('plans not enforced, no admin bands, or a plan it cannot read: the form opens (the server still decides)', async () => {
    expect(await freeBandLimitHit(bands, async () => ent('free', { enforced: false }))).toBeNull();
    expect(await freeBandLimitHit([{ id: 'c', user_role: 'member' }], async () => ent('free'))).toBeNull();
    expect(await freeBandLimitHit(bands, async (id) => (id === 'a' ? ent('free') : null))).toBeNull();
    expect(await freeBandLimitHit(bands, async () => { throw new Error('offline'); })).toBeNull();
  });
});
