import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import planCases from '../__fixtures__/planCases.json';
import {
  billingOf,
  entitlementsRow,
  LIMIT_KEYS,
  canUse,
  computeEntitlements,
  isOverLimit,
  limitFor,
  parseEntitlements,
  planLimitKey,
  plansEnforced,
  resolvePlan,
  type BandPlanRow,
  type Entitlements,
} from '../plans';

const now = new Date(planCases.now);

describe('plans: the effective plan of a band (shared with the SQL)', () => {
  for (const c of planCases.cases) {
    it(c.name, () => {
      expect(resolvePlan(c.row as BandPlanRow | null, now, c.graceDays)).toBe(c.expect);
    });
  }
});

const ent = (over: Partial<Entitlements> = {}): Entitlements => ({
  enforced: true,
  plan: 'free',
  source: null,
  status: null,
  trialEndsAt: null,
  grantUntil: null,
  isPayer: false,
  isAdmin: false,
  limits: { client_events_month: 2, admins: 3 },
  usage: {},
  checkout: false,
  notice: null,
  ...over,
});

describe('plans: limits', () => {
  it('switched off (the beta): every limit is unlimited', () => {
    const off = ent({ enforced: false });
    expect(plansEnforced(off)).toBe(false);
    expect(limitFor(off, 'client_events_month')).toBeNull();
    expect(canUse(off, 'client_events_month', 999)).toBe(true);
    expect(isOverLimit(off, 'admins', 999)).toBe(false);
  });

  it('nothing known yet (offline, first launch): never blocks in the app (the server decides)', () => {
    expect(plansEnforced(null)).toBe(false);
    expect(limitFor(null, 'admins')).toBeNull();
    expect(canUse(undefined, 'admins', 50)).toBe(true);
  });

  it('a key with no value written is unlimited', () => {
    expect(limitFor(ent(), 'storage_mb')).toBeNull();
    expect(canUse(ent(), 'storage_mb', 10_000)).toBe(true);
  });

  it('null is unlimited', () => {
    expect(limitFor(ent({ limits: { admins: null } }), 'admins')).toBeNull();
  });

  it('up to the limit is allowed, one more is not', () => {
    const e = ent();
    expect(limitFor(e, 'client_events_month')).toBe(2);
    expect(canUse(e, 'client_events_month', 1)).toBe(true);
    expect(canUse(e, 'client_events_month', 2)).toBe(false);
    expect(canUse(e, 'admins', 1, 2)).toBe(true);
    expect(canUse(e, 'admins', 2, 2)).toBe(false);
  });

  it('over the limit (after a downgrade) only when above it', () => {
    expect(isOverLimit(ent(), 'admins', 3)).toBe(false);
    expect(isOverLimit(ent(), 'admins', 4)).toBe(true);
  });

  it('the limit keys are the ones in the plan (§3.4)', () => {
    expect([...LIMIT_KEYS].sort()).toEqual(
      [
        'admins',
        'analytics_days',
        'bands_as_admin',
        'branding',
        'click_track',
        'client_events_month',
        'storage_mb',
      ].sort(),
    );
  });

  it('reads the key out of a server refusal (BW_PLAN_LIMIT:<key>)', () => {
    expect(planLimitKey({ message: 'BW_PLAN_LIMIT:client_events_month' })).toBe('client_events_month');
    // Retired (217, 218): no longer plan limits.
    for (const k of ['quotes_sent_month', 'contracts_sent_month', 'deputies', 'custom_templates', 'gear_items']) {
      expect(planLimitKey({ message: `BW_PLAN_LIMIT:${k}` })).toBeNull();
    }
    expect(planLimitKey({ message: 'x', hint: 'y', details: 'BW_PLAN_LIMIT:storage_mb' })).toBe('storage_mb');
    expect(planLimitKey({ message: 'BW_PLAN_LIMIT:nope' })).toBeNull();
    expect(planLimitKey({ message: 'duplicate key' })).toBeNull();
    expect(planLimitKey(null)).toBeNull();
  });
});

describe('plans: what the server sends (bw_band_entitlements)', () => {
  it('parses a full answer', () => {
    const e = parseEntitlements({
      enforced: true,
      plan: 'pro',
      source: 'grant',
      status: 'active',
      trial_ends_at: null,
      grant_until: '2027-03-31T22:00:00Z',
      is_payer: false,
      is_admin: true,
      limits: { admins: null, storage_mb: 10240, bad: 'x' },
      usage: { storage_mb: 12, bad: 'y' },
      checkout: false,
      notice: { date: '2027-01-01' },
      starts_on: '2027-01-01',
    });
    expect(e).toEqual({
      enforced: true,
      plan: 'pro',
      source: 'grant',
      status: 'active',
      trialEndsAt: null,
      grantUntil: '2027-03-31T22:00:00Z',
      isPayer: false,
      isAdmin: true,
      limits: { admins: null, storage_mb: 10240 },
      usage: { storage_mb: 12 },
      checkout: false,
      notice: { date: '2027-01-01' },
      startsOn: '2027-01-01',
      billing: null,
    });
  });

  it('the reader’s own subscription (347), and nothing when it can’t be read', () => {
    const b = { plan: 'bandleader', source: 'google', state: 'card_refused', until: '2027-01-08T12:00:00Z', renews_at: null, holds: true };
    const behind = parseEntitlements({ plan: 'pro', billing: { ...b, other_pays: true } })!;
    expect(behind.billing?.otherPays).toBe(true);
    const more = parseEntitlements({ plan: 'pro', refused_until: '2027-01-08T12:00:00Z', billing: { ...b, other_waits: true, founding_ends: true } })!;
    expect([more.billing?.otherWaits, more.billing?.foundingEnds, more.refusedUntil]).toEqual([true, true, '2027-01-08T12:00:00Z']);
    expect(parseEntitlements(entitlementsRow(more))).toEqual(more);
    expect(parseEntitlements(entitlementsRow(behind))?.billing).toEqual(behind.billing); // the device's own copy
    expect(parseEntitlements({ plan: 'pro', billing: b })?.billing).toEqual({ plan: 'bandleader', source: 'google', state: 'card_refused', until: '2027-01-08T12:00:00Z', renewsAt: null, holds: true });
    expect(parseEntitlements({ plan: 'pro', billing: { ...b, state: 'new_one' } })?.billing).toBeNull();
    expect(parseEntitlements({ plan: 'pro', billing: { ...b, source: 'grant' } })?.billing).toBeNull();
  });

  it('an unknown plan reads as Free; missing switches read as off', () => {
    const e = parseEntitlements({ plan: 'gold' });
    expect(e?.plan).toBe('free');
    expect(e?.enforced).toBe(false);
    expect(e?.checkout).toBe(false);
  });

  it('anything else: null', () => {
    expect(parseEntitlements(null)).toBeNull();
    expect(parseEntitlements('x')).toBeNull();
    expect(parseEntitlements([])).toBeNull();
  });
});

describe('plans: computed locally (demo), same shape as the server', () => {
  const base = {
    switches: [] as { key: string; enabled: boolean }[],
    planLimits: [
      { plan: 'free', key: 'admins', value: 3 },
      { plan: 'pro', key: 'admins', value: null },
    ],
    settings: [] as { key: string; value: unknown }[],
    bandPlan: null as BandPlanRow | null,
    payerUserId: null as string | null,
    userId: 'u1',
    isMember: true,
    isAdmin: true,
    now,
  };

  it('switched off by default (no row)', () => {
    const e = computeEntitlements(base)!;
    expect(e.enforced).toBe(false);
    expect(e.plan).toBe('free');
    expect(e.limits).toEqual({ admins: 3 });
  });

  it('switched on, Pro band: Pro limits', () => {
    const e = computeEntitlements({
      ...base,
      switches: [{ key: 'plans_enforced', enabled: true }],
      bandPlan: { plan: 'pro', source: 'paddle', status: 'active' },
      payerUserId: 'u1',
    })!;
    expect(e.enforced).toBe(true);
    expect(e.plan).toBe('pro');
    expect(e.limits).toEqual({ admins: null });
    expect(e.isPayer).toBe(true);
  });

  it('members see the plan and the limits, not how it is paid', () => {
    const e = computeEntitlements({
      ...base,
      isAdmin: false,
      bandPlan: { plan: 'pro', source: 'grant', status: 'active', grant_until: '2027-03-31T22:00:00Z' },
      payerUserId: 'someone',
      settings: [{ key: 'launch_notice', value: { date: '2027-01-01' } }],
    })!;
    expect(e.plan).toBe('pro');
    expect(e.source).toBeNull();
    expect(e.grantUntil).toBeNull();
    expect(e.isPayer).toBe(false);
    expect(e.notice).toBeNull();
  });

  // Walk 12-28, G1 and G2: a payer made a member saw no source, so no way to manage, cancel or be warned.
  it('who pays and is a member now sees how it is paid too', () => {
    const e = computeEntitlements({ ...base, isAdmin: false, bandPlan: { plan: 'pro', source: 'apple', status: 'active' }, payerUserId: 'u1' })!;
    expect(e.source).toBe('apple');
    expect(e.status).toBe('active');
    expect(e.checkout).toBe(false);
  });

  it('where a subscription stands, as 347 tells it', () => {
    const acct = { plan: 'pro', provider: 'paddle', status: 'active', current_period_end: '2027-01-30T00:00:00Z' };
    const at = (d: string) => new Date(d);
    expect(billingOf(acct, true, at('2027-01-03T00:00:00Z'), 7)).toMatchObject({ state: 'active', renewsAt: '2027-01-30T00:00:00Z', until: null });
    expect(billingOf({ ...acct, cancel_at: '2027-01-20T00:00:00Z' }, true, at('2027-01-03T00:00:00Z'), 7)).toMatchObject({ state: 'cancelled', until: '2027-01-20T00:00:00Z', renewsAt: null });
    const refused = { ...acct, status: 'past_due', past_due_since: '2027-01-01T00:00:00Z' };
    expect(billingOf(refused, true, at('2027-01-03T00:00:00Z'), 7)).toMatchObject({ state: 'card_refused', until: '2027-01-08T00:00:00.000Z' });
    expect(billingOf(refused, true, at('2027-01-12T00:00:00Z'), 7)).toMatchObject({ state: 'unpaid' });
    expect(billingOf(refused, true, at('2027-03-12T00:00:00Z'), 7)).toBeNull();
    // Canceled while the card was refused: it ends, no card to update.
    const ended = { ...refused, cancel_at: '2027-01-30T00:00:00Z' };
    expect(billingOf(ended, true, at('2027-01-03T00:00:00Z'), 7)).toMatchObject({ state: 'cancelled', until: '2027-01-08T00:00:00.000Z' });
    expect(billingOf(ended, true, at('2027-01-12T00:00:00Z'), 7)).toBeNull();
    expect(billingOf({ ...acct, status: 'paused' }, true, at('2027-01-03T00:00:00Z'), 7)).toMatchObject({ state: 'paused' });
    expect(billingOf({ ...acct, status: 'ended' }, true, at('2027-01-03T00:00:00Z'), 7)).toBeNull();
    // Given back and never canceled: it charges again (G4), until its next charge is a week overdue.
    const back = { ...acct, status: 'ended', refunded_until: '2027-01-02T00:00:00Z' };
    expect(billingOf(back, true, at('2027-01-03T00:00:00Z'), 7)).toMatchObject({ state: 'refunded', renewsAt: '2027-01-30T00:00:00Z' });
    expect(billingOf({ ...back, cancel_at: '2027-01-03T00:00:00Z' }, true, at('2027-01-03T00:00:00Z'), 7)).toBeNull();
    expect(billingOf(back, true, at('2027-02-12T00:00:00Z'), 7)).toBeNull();
    expect(billingOf({ ...acct, provider: 'grant' }, true, at('2027-01-03T00:00:00Z'), 7)).toBeNull();
  });

  it('admins get the launch notice while the plans are off', () => {
    const notice = { date: '2027-01-01' };
    expect(computeEntitlements({ ...base, settings: [{ key: 'launch_notice', value: notice }] })!.notice).toEqual(notice);
    expect(
      computeEntitlements({
        ...base,
        switches: [{ key: 'plans_enforced', enabled: true }],
        settings: [{ key: 'launch_notice', value: notice }],
      })!.notice,
    ).toBeNull();
  });

  it('not a member: nothing', () => {
    expect(computeEntitlements({ ...base, isMember: false, isAdmin: false })).toBeNull();
  });
});
