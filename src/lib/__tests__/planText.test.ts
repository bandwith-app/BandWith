import { afterEach, describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import type { Entitlements, PayerBilling } from '../plans';
import { planLine, planName, planUsageRows, planNotice, noticeDate, planStart, planWillInclude, PLAN_SITE_URL, madeWithMark, bandWithFooter, storageAmounts, planIncludes, planUpgradeShown, firstOfMonthLabel, longDate, offerDate, chooseFrom, ownPlanLine, subscriptionLine } from '../planText';
import { setLocalePref } from '@/lib/i18n';
import { demoPlanLimits } from '../demo/planRows';

const now = new Date('2026-12-01T12:00:00Z');
const ent = (over: Partial<Entitlements> = {}): Entitlements => ({
  enforced: true,
  plan: 'free',
  source: null,
  status: null,
  trialEndsAt: null,
  grantUntil: null,
  isPayer: false,
  isAdmin: true,
  limits: {},
  usage: {},
  checkout: false,
  notice: null,
  ...over,
});

describe('plan text: the name', () => {
  it('product names stay English; the beta reads as Free', () => {
    expect(planName(ent({ plan: 'pro' }))).toBe('Pro');
    expect(planName(ent({ plan: 'bandleader' }))).toBe('Bandleader');
    expect(planName(ent({ plan: 'pro', enforced: false }))).toBe('Free');
    expect(planName(null)).toBe('Free');
  });
});

describe('plan text: the Upgrade call on the plan card (Settings, Account hub)', () => {
  it('only an admin of a Free band, with the plans on', () => {
    expect(planUpgradeShown(ent())).toBe(true);
    expect(planUpgradeShown(ent({ isAdmin: false }))).toBe(false);
    expect(planUpgradeShown(ent({ plan: 'pro' }))).toBe(false);
    expect(planUpgradeShown(ent({ plan: 'bandleader' }))).toBe(false);
    // The plans off (every band "Free for now") or not known yet: nothing to sell.
    expect(planUpgradeShown(ent({ enforced: false }))).toBe(false);
    expect(planUpgradeShown(null)).toBe(false);
  });
});

describe('plan text: the line under the name', () => {
  it('not known yet', () => {
    expect(planLine(null, now)).toBe('Checking your band’s plan…');
  });

  it('switched off: Free for now, for admins', () => {
    expect(planLine(ent({ enforced: false }), now)).toBe('Free for now: every tool, as your role allows.');
  });

  // UX audit 12-15 W-5: "Free for now" read like a bill coming; a member never pays for the band.
  it('members: the plan, who manages it, and that they never pay', () => {
    expect(planLine(ent({ isAdmin: false, plan: 'pro' }), now)).toBe('Your band is on Pro. Your admin manages the plan; you never pay for the band.');
    expect(planLine(ent({ enforced: false, isAdmin: false }), now)).toBe('Your band is on Free. Your admin manages the plan; you never pay for the band.');
  });

  // E-3: someone who pays but is no longer an admin is told so (and can manage it).
  it('a member who pays: paid by them', () => {
    expect(planLine(ent({ isAdmin: false, isPayer: true, plan: 'pro', source: 'apple', status: 'active' }), now)).toBe('Paid by you.');
    expect(planLine(ent({ isAdmin: false, isPayer: true, plan: 'bandleader', source: 'paddle', status: 'active' }), now)).toBe('Covered by your Bandleader plan.');
  });

  it('admins: Free', () => {
    expect(planLine(ent(), now)).toBe('Everything you need to play, with a few limits.');
  });

  it('admins: a trial counts the days left', () => {
    expect(planLine(ent({ plan: 'pro', source: 'trial', status: 'trialing', trialEndsAt: '2026-12-10T12:00:00Z' }), now)).toBe('Trial: 9 days left.');
    expect(planLine(ent({ plan: 'pro', source: 'trial', status: 'trialing', trialEndsAt: '2026-12-02T10:00:00Z' }), now)).toBe('Trial: 1 day left.');
  });

  it('admins: offered by BandWith, forever or until a date', () => {
    expect(planLine(ent({ plan: 'pro', source: 'grant', status: 'active' }), now)).toBe('Offered by BandWith.');
    expect(planLine(ent({ plan: 'pro', source: 'grant', status: 'active', grantUntil: '2027-03-31T22:00:00Z' }), now)).toMatch(
      /^Offered by BandWith until .*2027/,
    );
  });

  it('admins: paid by you or by another admin; a failed payment says so', () => {
    expect(planLine(ent({ plan: 'pro', source: 'paddle', status: 'active', isPayer: true }), now)).toBe('Paid by you.');
    expect(planLine(ent({ plan: 'pro', source: 'paddle', status: 'active' }), now)).toBe('Paid by another admin of the band.');
    expect(planLine(ent({ plan: 'pro', source: 'paddle', status: 'past_due', isPayer: true }), now)).toBe(
      'The last payment didn’t go through. Update the card to keep Pro.',
    );
  });

  // Walk 12-28, G5 and G6: a canceled plan and a refused card read like a plan that runs, with no date anywhere.
  it('who pays reads where their own subscription stands, admin or not', () => {
    const own = (b: Partial<PayerBilling>, over: Partial<Entitlements> = {}) =>
      planLine(ent({ plan: 'pro', source: 'paddle', status: 'active', isPayer: true, billing: { plan: 'pro', source: 'paddle', state: 'active', until: null, renewsAt: null, holds: true, ...b }, ...over }), now);
    expect(own({ renewsAt: '2027-01-30T12:00:00Z' })).toBe('Paid by you. Renews on January 30, 2027.');
    expect(own({ renewsAt: '2027-01-30T12:00:00Z' }, { isAdmin: false })).toBe('Paid by you. Renews on January 30, 2027.');
    expect(own({})).toBe('Paid by you.');
    expect(own({ plan: 'bandleader', renewsAt: '2027-01-30T12:00:00Z' }, { plan: 'bandleader' })).toBe('Covered by your Bandleader plan. Renews on January 30, 2027.');
    expect(own({ state: 'cancelled', until: '2027-01-20T12:00:00Z' })).toBe('Canceled. Pro until January 20, 2027, then Free: nothing is deleted.');
    expect(own({ state: 'card_refused', until: '2027-01-08T12:00:00Z' }, { status: 'past_due' })).toBe('The last payment didn’t go through. Update the card by January 8, 2027 to keep Pro.');
    expect(own({ state: 'unpaid', until: '2026-11-20T12:00:00Z' }, { plan: 'free', status: 'past_due' })).toBe('The last payment didn’t go through, so Pro is off. Update the card to turn it back on.');
    expect(own({ state: 'paused' }, { plan: 'free', status: 'paused' })).toBe('Your subscription is paused. Resume it to turn Pro back on.');
  });

  it('two plans on one band: the line is the band’s, and the reader’s own is said apart', () => {
    const e = ent({ plan: 'bandleader', source: 'paddle', status: 'active', billing: { plan: 'pro', source: 'paddle', state: 'active', until: null, renewsAt: '2027-01-30T12:00:00Z', holds: false } });
    expect(planLine(e, now)).toBe('Covered by another admin’s Bandleader plan.');
    expect(ownPlanLine(e)).toBe('You also pay for Pro yourself. It renews on January 30, 2027. It takes over when the other admin’s plan ends.');
    expect(ownPlanLine(ent({ ...e, billing: { ...e.billing!, state: 'cancelled', renewsAt: null, until: '2027-01-20T12:00:00Z' } }))).toBe('Your own Pro is canceled. It ends on January 20, 2027.');
    expect(ownPlanLine(ent({ plan: 'pro', billing: { ...e.billing!, holds: true } }))).toBeNull();
    // Third payments review 12-28, M4: another admin's plan holds the band.
    const over = { ...e.billing!, state: 'unpaid' as const, renewsAt: null, otherPays: true };
    expect(ownPlanLine(ent({ ...e, billing: over }))).toBe('Another admin pays for this band now, and the last payment for your own Pro didn’t go through. Cancel yours: if your card works again, you both pay.');
    expect(subscriptionLine(over)).toBe(ownPlanLine(ent({ ...e, billing: over })));
    expect(ownPlanLine(ent({ ...e, billing: { ...over, state: 'paused' } }))).toBe('Another admin pays for this band now, and your own Pro is paused. Cancel yours: when it starts again, you both pay.');
    expect(ownPlanLine(ent({ ...e, billing: { ...over, otherPays: undefined } }))).toBe('The last payment for your own Pro didn’t go through. Update the card and it goes on by itself.');
  });
});

// Second walk 12-28.
describe('plan text: two admins, a founding price', () => {
  const b = (over: Partial<PayerBilling>): PayerBilling => ({ plan: 'pro', source: 'paddle', state: 'active', until: null, renewsAt: '2027-01-30T12:00:00Z', holds: true, ...over });
  const mine = (over: Partial<PayerBilling>, e: Partial<Entitlements> = {}) => ent({ plan: 'pro', source: 'paddle', status: 'active', isPayer: over.holds !== false, billing: b(over), ...e });

  it('G2: both pay: each reads whose is in use, that the other isn’t needed, and what to do', () => {
    const behind = mine({ holds: false, otherPays: true });
    expect(planLine(behind, now)).toBe('Paid by another admin of the band.');
    expect(ownPlanLine(behind)).toBe('You also pay for Pro yourself. The band needs only one, and the other admin’s is in use. Cancel yours, or it renews on January 30, 2027.');
    expect(subscriptionLine(b({ holds: false, otherPays: true }))).toBe('The band needs only one, and the other admin’s is in use. Cancel yours, or it renews on January 30, 2027.');
    expect(ownPlanLine(mine({ holds: false, otherPays: true, renewsAt: null }))).toBe('You also pay for Pro yourself. The band needs only one, and the other admin’s is in use. Cancel yours.');
    const inUse = mine({ otherWaits: true });
    expect(planLine(inUse, now)).toBe('Paid by you. Renews on January 30, 2027.');
    expect(ownPlanLine(inUse)).toBe('Another admin also pays for Pro on this band. Yours is in use and theirs isn’t needed: ask them to cancel it, in Plan.');
  });
  it('G2: the other one is ending, or its card was refused: mine is kept, it takes over', () => {
    expect(ownPlanLine(mine({ holds: false }))).toBe('You also pay for Pro yourself. It renews on January 30, 2027. It takes over when the other admin’s plan ends.');
    expect(ownPlanLine(mine({ holds: false }, { source: 'grant' }))).toBe('You also pay for Pro yourself. It renews on January 30, 2027.');
  });
  it('mine stops and another admin’s waits: the band doesn’t go to Free', () => {
    expect(planLine(mine({ state: 'cancelled', until: '2027-01-20T12:00:00Z', renewsAt: null, otherWaits: true }), now)).toBe('Canceled. Pro until January 20, 2027, then another admin’s Pro goes on for this band.');
    const refusedCard = mine({ state: 'card_refused', until: '2027-01-08T12:00:00Z', renewsAt: null, otherWaits: true }, { status: 'past_due' });
    expect(planLine(refusedCard, now)).toContain('Cancel yours: if your card works again, you both pay.');
    expect(ownPlanLine(refusedCard)).toBeNull();
  });
  it('G5: the founding price goes with the subscription', () => {
    const line = (over: Partial<PayerBilling>) => planLine(mine({ foundingEnds: true, renewsAt: null, ...over }), now);
    expect(line({ state: 'card_refused', until: '2027-01-08T12:00:00Z' })).toBe('The last payment didn’t go through. Update the card by January 8, 2027 to keep Pro and your founding price.');
    expect(line({ state: 'card_refused' })).toBe('The last payment didn’t go through. Update the card to keep Pro and your founding price.');
    expect(line({ state: 'cancelled', until: '2027-01-20T12:00:00Z' })).toBe('Canceled. Pro until January 20, 2027, then Free: nothing is deleted. The founding price ends that day too.');
  });
});

describe('plan text: usage meters', () => {
  it('none while switched off, none for members', () => {
    const limits = { deputies: 3 };
    const usage = { deputies: 1 };
    expect(planUsageRows(ent({ enforced: false, limits, usage }))).toEqual([]);
    expect(planUsageRows(ent({ isAdmin: false, limits, usage }))).toEqual([]);
  });

  it('only limits with a number, in a fixed order, with what is used', () => {
    const rows = planUsageRows(
      ent({
        limits: { storage_mb: 250, client_events_month: 1, deputies: 3, admins: null, branding: 0, analytics_days: 30 },
        usage: { storage_mb: 12, client_events_month: 2, deputies: 4, admins: 2 },
      } as Partial<Entitlements>),
    );
    // deputies: retired (218), never a meter even if an old row has a number.
    expect(rows).toEqual([
      { key: 'client_events_month', label: 'Client events this month', value: '2 of 1', fill: 1, over: true },
      { key: 'storage_mb', label: 'Storage', value: '12 of 250 MB', fill: 12 / 250, over: false },
    ]);
  });
});

// L8: the pricing page says 1 GB and 10 GB; the meter says it the same way.
describe('plan text: storage in the units the pricing page uses', () => {
  it('GB from a 1 GB room up, MB below', () => {
    expect(storageAmounts(300, 1024)).toEqual({ used: '0.3', limit: '1', unit: 'GB' });
    expect(storageAmounts(0, 10240)).toEqual({ used: '0', limit: '10', unit: 'GB' });
    expect(storageAmounts(1100, 1024)).toEqual({ used: '1.1', limit: '1', unit: 'GB' });
    expect(storageAmounts(12, 250)).toEqual({ used: '12', limit: '250', unit: 'MB' });
  });

  it('the meter reads “0.3 of 1 GB”', () => {
    const rows = planUsageRows(ent({ limits: { storage_mb: 1024 }, usage: { storage_mb: 300 } } as Partial<Entitlements>));
    expect(rows).toEqual([{ key: 'storage_mb', label: 'Storage', value: '0.3 of 1 GB', fill: 300 / 1024, over: false }]);
  });
});

describe('plan text: the launch notice', () => {
  it('admins, while switched off, with a date', () => {
    expect(planNotice(ent({ enforced: false, notice: { date: '2027-01-01' } }))).toMatchObject({ date: '2027-01-01' });
    expect(planNotice(ent({ enforced: false, notice: {} }))).toBeNull();
    expect(planNotice(ent({ enforced: true, notice: { date: '2027-01-01' } }))).toBeNull();
    expect(planNotice(ent({ enforced: false, isAdmin: false, notice: { date: '2027-01-01' } }))).toBeNull();
  });

  it('Dec 23: a day alone is that day in New York too, not the evening before', () => {
    vi.stubEnv('TZ', 'America/New_York');
    try {
      expect(new Date('2027-01-01').getDate()).toBe(31);
      expect(noticeDate({ date: '2027-01-01' })).toBe('January 1, 2027');
      expect(noticeDate({ date: '2027-01-01T10:00:00Z' })).toBe('January 1, 2027');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('Dec 23: the Plan screen shows the start until anyone can buy, on a test band too, apart from the Home notice', () => {
    const startsOn = '2027-01-01';
    const dec23 = new Date('2026-12-23T12:00:00Z');
    expect(planStart(ent({ enforced: false, startsOn }), dec23)).toEqual({ date: startsOn });
    expect(planNotice(ent({ enforced: false, startsOn }))).toBeNull();
    expect(planStart(ent({ enforced: true, startsOn }), dec23)).toEqual({ date: startsOn });
    expect(planStart(ent({ enforced: true, checkout: true, startsOn }), dec23)).toBeNull();
    expect(planStart(ent({ enforced: true }), dec23)).toBeNull();
    expect(planStart(ent({ enforced: false, isAdmin: false, startsOn }), dec23)).toBeNull();
    expect(planStart(ent({ enforced: false, notice: { date: '2027-01-02' } }), dec23)).toEqual({ date: '2027-01-02' });
    expect(planStart(null, dec23)).toBeNull();
    // A copy kept on the device since before the start: not announced as still to come (New York's day).
    expect(planStart(ent({ enforced: false, startsOn }), new Date('2027-01-01T04:59:00Z'))).toEqual({ date: startsOn });
    expect(planStart(ent({ enforced: false, startsOn }), new Date('2027-01-01T05:01:00Z'))).toBeNull();
  });

  it('Dec 23: before the start each plan says the numbers of the pricing page', () => {
    expect(planWillInclude('pro')).toBe('Everything in Free, plus unlimited client events, up to 3 admins and 10 GB of storage, and the click apart from the backing track.');
    expect(planWillInclude('bandleader')).toBe('Pro on up to 5 bands you run: unlimited client events, up to 3 admins and 10 GB of storage for each, and the click apart from the backing track.');
  });

  it('the plans page lives on the web app', () => {
    expect(PLAN_SITE_URL).toBe('https://app.bandwith.fun/plans');
  });
});

describe('plan text: the "Made with BandWith" mark (branding)', () => {
  it('only when the plans are on and branding is 0', () => {
    expect(madeWithMark(ent({ limits: { branding: 0 } }))).toBe(true);
    expect(madeWithMark(ent({ limits: { branding: 1 } }))).toBe(false);
    expect(madeWithMark(ent({ limits: {} }))).toBe(false);
    expect(madeWithMark(ent({ enforced: false, limits: { branding: 0 } }))).toBe(false);
    expect(madeWithMark(null)).toBe(false);
  });
  it('the contract footer keeps "with BandWith" unless the plan includes branding', () => {
    expect(bandWithFooter(null)).toBe(true);
    expect(bandWithFooter(ent({ enforced: false }))).toBe(true);
    expect(bandWithFooter(ent({ limits: { branding: 0 } }))).toBe(true);
    expect(bandWithFooter(ent({ limits: { branding: 1 } }))).toBe(false);
    expect(bandWithFooter(ent({ limits: {} }))).toBe(false);
  });
});

// App Store 3.1.2(c): before paying, the card says what the plan gives.
describe('plan text: what a plan includes', () => {
  // The rows the server answers with on Free, once they are written.
  const rows = (plan: string) => Object.fromEntries(demoPlanLimits().filter((r) => r.plan === plan).map((r) => [r.key, r.value])) as Record<string, number | null>;
  const free = ent({ limits: rows('free') });

  it('Pro: the counted limits of the pricing page', () => {
    expect(planIncludes('pro', free)).toBe('Everything in Free, plus unlimited client events, up to 3 admins and 10 GB of storage, and the click apart from the backing track.');
  });

  it('Bandleader: Pro on each band, up to the server’s number of bands', () => {
    expect(planIncludes('bandleader', free, 4)).toBe(
      'Pro on up to 4 bands you run: unlimited client events, up to 3 admins and 10 GB of storage for each, and the click apart from the backing track.',
    );
  });

  it('says what the plan rows say: the same admins and storage, and no number for client events', () => {
    for (const plan of ['pro', 'bandleader'] as const) {
      const row = rows(plan);
      const storage = storageAmounts(0, Number(row.storage_mb));
      expect(row.client_events_month).toBeNull();
      expect(planIncludes(plan, free, 5)).toContain(`up to ${row.admins} admins and ${storage.limit} ${storage.unit} of storage`);
      // On a trial the band's own rows are Pro's: the same line.
      expect(planIncludes(plan, ent({ plan: 'pro', source: 'trial', limits: row }), 5)).toBe(planIncludes(plan, free, 5));
    }
  });

  // Production, 2026-12-10: plan_limits has no rows and plan_settings no bandleader_band_cap.
  it('limits not written on the server: words, no numbers, nothing "unlimited"', () => {
    expect(planIncludes('pro', ent())).toBe('Everything in Free, plus more room for client events, admins and storage, and the click apart from the backing track.');
    expect(planIncludes('bandleader', ent(), null)).toBe('Pro on the bands you run, with one payment: more room for client events, admins and storage, and the click apart from the backing track.');
    expect(planIncludes('bandleader', free, null)).toBe(planIncludes('bandleader', ent(), null));
    expect(planIncludes('bandleader', ent(), 5)).toBe(planIncludes('bandleader', ent(), null));
    for (const e of [ent(), ent({ limits: { admins: null, storage_mb: null } }), null]) {
      for (const plan of ['pro', 'bandleader'] as const) expect(planIncludes(plan, e)).not.toMatch(/\d|null|undefined|unlimited|\{/i);
    }
  });

  it('never a price', () => {
    for (const plan of ['pro', 'bandleader'] as const) expect(planIncludes(plan, free, 5)).not.toMatch(/[$€£]/);
  });
});

/**
 * The heads-up says when the next client event opens: always the 1st of a
 * month. French writes "1er décembre" and Italian "1° dicembre" (owner 12-13:
 * "1 décembre" / "il 1 dicembre" read wrong); the other languages keep Intl.
 */
describe('firstOfMonthLabel: the 1st of next month, as each language writes it', () => {
  const dec1 = new Date(2026, 11, 1);
  it('French: 1er', () => expect(firstOfMonthLabel(dec1, 'fr')).toBe('1er décembre'));
  it('Italian: 1°', () => expect(firstOfMonthLabel(dec1, 'it')).toBe('1° dicembre'));
  it('English, German, Spanish, Portuguese: as Intl writes them', () => {
    expect(firstOfMonthLabel(dec1, 'en')).toBe('December 1');
    expect(firstOfMonthLabel(dec1, 'de')).toBe('1. Dezember');
    expect(firstOfMonthLabel(dec1, 'es')).toBe('1 de diciembre');
    expect(firstOfMonthLabel(dec1, 'pt')).toBe('1 de dezembro');
  });
});

describe('Dec 23: dates of what BandWith offers', () => {
  // The last second of March 31 in New York (313): already April 1 in Rome.
  const LAST = '2027-04-01T03:59:59+00:00';
  const free = ent({ source: 'grant', status: 'active', plan: 'pro', grantUntil: LAST });
  const feb = new Date('2027-02-01T12:00:00Z');
  afterEach(async () => {
    vi.unstubAllEnvs();
    await setLocalePref('en');
  });

  it('one last day for everyone: March 31 in Rome and in Los Angeles too', () => {
    for (const tz of ['America/New_York', 'Europe/Rome', 'America/Los_Angeles']) {
      vi.stubEnv('TZ', tz);
      expect(offerDate(LAST), tz).toBe('March 31, 2027');
      expect(planLine(free, feb), tz).toBe('Offered by BandWith until March 31, 2027.');
      expect(chooseFrom(free, false, feb), tz).toBe('You can choose a plan from April 1, 2027.');
    }
  });

  it('from when a plan can be chosen: only on free months without the founding price, for admins', () => {
    expect(chooseFrom(free, true, feb)).toBeNull(); // a founding band chooses now
    expect(chooseFrom(free, undefined, feb)).toBeNull(); // not answered yet
    expect(chooseFrom(free, false, feb, 'pro')).toBe('You can choose Pro for this band from April 1, 2027.');
    expect(chooseFrom(free, false, feb, 'bandleader')).toBe('Your Bandleader plan covers this band from April 1, 2027.');
    expect(chooseFrom({ ...free, grantUntil: null }, false, feb)).toBeNull(); // a partner band: no end
    expect(chooseFrom({ ...free, isAdmin: false }, false, feb)).toBeNull();
    expect(chooseFrom({ ...free, enforced: false }, false, feb)).toBeNull();
    expect(chooseFrom({ ...free, source: 'apple' }, false, feb)).toBeNull();
    expect(chooseFrom(free, false, new Date('2027-04-01T04:00:00Z'))).toBeNull();
  });

  it('Italian and French write the first of the month as 1° and 1er', async () => {
    await setLocalePref('it');
    expect(longDate('2027-01-01')).toBe('1° gennaio 2027');
    expect(longDate('2027-01-11')).toBe('11 gennaio 2027');
    expect(longDate('2027-03-31')).toBe('31 marzo 2027');
    await setLocalePref('fr');
    expect(longDate('2027-01-01')).toBe('1er janvier 2027');
    await setLocalePref('es');
    expect(longDate('2027-01-01')).toBe('1 de enero de 2027');
  });
});
