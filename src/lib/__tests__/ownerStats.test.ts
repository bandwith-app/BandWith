// The owner's home-screen counter (supabase/functions/owner-stats): the
// numbers are aggregates only, test bands and test accounts never count,
// days are New York days, limit levels are ok / warn ≥70% / alert ≥90%, and
// a wrong or missing token gets nothing (not even a database read).
import { describe, expect, it, vi } from 'vitest';
import {
  computeOwnerStats,
  countResendEmails,
  isTestBandName,
  isTestEmail,
  limitLevel,
  LIMITS,
  nyDay,
  nyMidnight,
  nyWeekStart,
  ownerStatsHandler,
  parseQuotaHeader,
  parseResendDate,
  presentedToken,
  RESEND_PLAN,
  resendCycle,
  shiftDay,
  SUPABASE_PLAN,
  testAccountIds,
  tokenMatches,
  worstLevel,
  type OwnerStatsInput,
} from '../../../supabase/functions/_shared/owner-stats';
import edgeIndex from '../../../supabase/functions/owner-stats/index.ts?raw';

const NOW = new Date('2026-11-29T19:30:00Z'); // Sunday 29 Nov 2026, 14:30 in New York (EST)
const TOKEN = 'a'.repeat(48);

const empty = (): OwnerStatsInput => ({
  accounts: [],
  bands: [],
  memberships: [],
  exemptUserIds: [],
  activity: [],
  rehearsalSessions: [],
  weekGigs: [],
  livePackEventIds: [],
  capacity: null,
  waitlist: null,
  emails24h: null,
  emailsMonth: null,
  errors: [],
  bandEvents: [],
  languages: [],
  devices: [],
  invites: [],
  clientErrors: [],
  presence: [],
  eventBandIds: [],
  founders: [],
  clientEvents: [],
  freeClientEventsLimit: null,
  publicGigs: [],
  gigHits: [],
  bandPlans: [],
  billing: [],
});

const account = (id: string, created_at: string, extra: Partial<OwnerStatsInput['accounts'][number]> = {}) => ({
  id,
  email: `${id}@gmail.com`,
  created_at,
  email_confirmed_at: created_at,
  last_sign_in_at: null,
  is_anonymous: false,
  ...extra,
});

describe('New York days', () => {
  it('a UTC instant falls on its New York calendar day', () => {
    expect(nyDay(new Date('2026-11-29T04:59:59Z'))).toBe('2026-11-28');
    expect(nyDay(new Date('2026-11-29T05:00:00Z'))).toBe('2026-11-29');
    // Summer time (EDT, UTC-4)
    expect(nyDay(new Date('2026-07-04T03:59:59Z'))).toBe('2026-07-03');
    expect(nyDay(new Date('2026-07-04T04:00:00Z'))).toBe('2026-07-04');
  });

  it('midnight in New York, across the daylight-saving changes', () => {
    expect(nyMidnight('2026-11-29').toISOString()).toBe('2026-11-29T05:00:00.000Z');
    expect(nyMidnight('2026-07-04').toISOString()).toBe('2026-07-04T04:00:00.000Z');
    // Spring forward on 8 Mar 2026 happens at 2 am: that midnight is still EST.
    expect(nyMidnight('2026-03-08').toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(nyMidnight('2026-03-09').toISOString()).toBe('2026-03-09T04:00:00.000Z');
    // Fall back on 1 Nov 2026.
    expect(nyMidnight('2026-11-01').toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(nyMidnight('2026-11-02').toISOString()).toBe('2026-11-02T05:00:00.000Z');
  });

  it('shifts days on the calendar and starts weeks on Monday', () => {
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(nyWeekStart('2026-11-29')).toBe('2026-11-23'); // Sunday → the Monday before
    expect(nyWeekStart('2026-11-23')).toBe('2026-11-23');
    expect(nyWeekStart('2026-11-24')).toBe('2026-11-23');
  });

  it('a sign-up at 23:30 New York time counts for that day, not the next (UTC) one', () => {
    const input = empty();
    input.accounts = [
      account('late-sat', '2026-11-29T04:30:00Z'), // Sat 28 Nov, 23:30 NY
      account('sun-early', '2026-11-29T05:10:00Z'), // Sun 29 Nov, 00:10 NY
    ];
    const s = computeOwnerStats(input, NOW);
    expect(s.today).toBe('2026-11-29');
    expect(s.signups.today).toBe(1);
    expect(s.signups.series14[13]).toBe(1);
    expect(s.signups.series14[12]).toBe(1);
  });
});

describe('test bands and test accounts never count', () => {
  it('knows the three test bands by name, whatever the case or spacing', () => {
    expect(isTestBandName('GB Admin Band')).toBe(true);
    expect(isTestBandName('  velvet static ')).toBe(true);
    expect(isTestBandName('Gli Sprucidi')).toBe(true);
    expect(isTestBandName('Mirage Music')).toBe(false);
    expect(isTestBandName(null)).toBe(false);
  });

  it("Apple's review bands (the demo account's, 12-08) are test bands too, numbered or not", () => {
    expect(isTestBandName('App Review Band')).toBe(true);
    expect(isTestBandName('App Review Band 2')).toBe(true);
    expect(isTestBandName('app review band 3')).toBe(true);
    expect(isTestBandName('App Reviewers United')).toBe(false);
    expect(isTestBandName('The App Review Band')).toBe(false);
  });

  it('knows test addresses', () => {
    expect(isTestEmail('emma.carter@example.com')).toBe(true);
    expect(isTestEmail('qa@bandwith.test')).toBe(true);
    expect(isTestEmail('me+test@gmail.com')).toBe(true);
    expect(isTestEmail('drummer@gmail.com')).toBe(false);
    expect(isTestEmail(null)).toBe(false);
  });

  it('test accounts: exempt, test address, or only in test bands; a Mirage member counts', () => {
    const ids = testAccountIds({
      accounts: [
        account('only-test', '2026-11-01T12:00:00Z'),
        account('both', '2026-11-01T12:00:00Z'),
        account('exempt', '2026-11-01T12:00:00Z'),
        account('fake', '2026-11-01T12:00:00Z', { email: 'leo@example.com' }),
        account('real', '2026-11-01T12:00:00Z'),
      ],
      testBandIds: new Set(['gb']),
      memberships: [
        { band_id: 'gb', user_id: 'only-test' },
        { band_id: 'gb', user_id: 'both' },
        { band_id: 'mirage', user_id: 'both' },
        { band_id: 'mirage', user_id: 'real' },
      ],
      exemptUserIds: ['exempt'],
    });
    expect([...ids].sort()).toEqual(['exempt', 'fake', 'only-test']);
  });

  it('one case at a time: two test bands only → test; test band + any real band → real; no band → real', () => {
    const rule = (memberships: { band_id: string; user_id: string }[]) =>
      testAccountIds({
        accounts: [account('x', '2026-11-01T12:00:00Z')],
        memberships,
        testBandIds: new Set(['gb', 'vs', 'gs']),
        exemptUserIds: [],
      }).has('x');
    expect(rule([{ band_id: 'gb', user_id: 'x' }, { band_id: 'vs', user_id: 'x' }])).toBe(true);
    expect(rule([{ band_id: 'gs', user_id: 'x' }])).toBe(true);
    expect(rule([{ band_id: 'gb', user_id: 'x' }, { band_id: 'mirage', user_id: 'x' }])).toBe(false);
    expect(rule([{ band_id: 'vs', user_id: 'x' }, { band_id: 'some-new-band', user_id: 'x' }])).toBe(false);
    expect(rule([])).toBe(false); // a new sign-up with no band yet is a real person
  });

  it('sign-ups, new bands, active bands, Live and MAU leave the test ones out', () => {
    const input = empty();
    input.bands = [
      { id: 'gb', name: 'GB Admin Band', created_at: '2026-11-29T15:00:00Z' },
      { id: 'vs', name: 'Velvet Static', created_at: '2026-11-29T15:00:00Z' },
      { id: 'gs', name: 'Gli Sprucidi', created_at: '2026-11-29T15:00:00Z' },
      { id: 'mirage', name: 'Mirage Music', created_at: '2026-10-01T15:00:00Z' },
      { id: 'new', name: 'The Newcomers', created_at: '2026-11-29T16:00:00Z' },
    ];
    input.accounts = [
      account('tester', '2026-11-29T15:00:00Z', { last_sign_in_at: '2026-11-29T15:00:00Z' }),
      account('qa', '2026-11-29T15:00:00Z', { email: 'qa@example.com', last_sign_in_at: '2026-11-29T15:00:00Z' }),
      account('ghost', '2026-11-29T15:00:00Z', { is_anonymous: true, email: null, last_sign_in_at: '2026-11-29T15:00:00Z' }),
      account('singer', '2026-11-29T16:00:00Z', { last_sign_in_at: '2026-11-29T16:00:00Z' }),
      account('mirage-bass', '2026-10-01T16:00:00Z'),
    ];
    input.memberships = [
      { band_id: 'gb', user_id: 'tester' },
      { band_id: 'new', user_id: 'singer' },
      { band_id: 'mirage', user_id: 'mirage-bass' },
    ];
    input.activity = [
      { band_id: 'gb', user_id: 'tester', at: '2026-11-29T15:00:00Z' },
      { band_id: 'vs', user_id: null, at: '2026-11-28T15:00:00Z' },
      { band_id: 'mirage', user_id: 'mirage-bass', at: '2026-11-27T15:00:00Z' },
      { band_id: 'new', user_id: 'singer', at: '2026-11-29T16:30:00Z' },
    ];
    input.rehearsalSessions = [
      { band_id: 'gs', started_at: '2026-11-24T23:00:00Z' },
      { band_id: 'mirage', started_at: '2026-11-25T23:00:00Z' },
    ];
    input.weekGigs = [
      { id: 'g-test', band_id: 'gb', event_date: '2026-11-27', event_type: 'gig', status: 'confirmed' },
      { id: 'g-mirage', band_id: 'mirage', event_date: '2026-11-28', event_type: 'gig', status: 'confirmed' },
    ];
    input.livePackEventIds = ['g-test', 'g-mirage'];

    const s = computeOwnerStats(input, NOW);
    expect(s.signups.today).toBe(1); // singer only
    expect(s.bands.today).toBe(1); // The Newcomers only
    expect(s.active_bands_7d).toBe(2); // Mirage + The Newcomers
    expect(s.live_week).toEqual({ total: 2, rehearsals: 1, gigs: 1, since: '2026-11-23' });
    expect(s.limits.mau_30d.used).toBe(2); // singer + mirage-bass
    expect(s.excluded).toEqual({ bands: 3, accounts: 3 });
  });
});

describe('the counts', () => {
  it('today, yesterday by this hour, 7 and 30 days, a 14-day series', () => {
    const input = empty();
    input.accounts = [
      account('a', '2026-11-29T15:00:00Z'), // today
      account('b', '2026-11-28T15:00:00Z'), // yesterday 10:00 NY, before this hour
      account('c', '2026-11-29T01:00:00Z'), // yesterday 20:00 NY, after this hour
      account('d', '2026-11-23T15:00:00Z'), // 6 days ago: in 7 d
      account('e', '2026-11-22T15:00:00Z'), // 7 days ago: not in 7 d
      account('f', '2026-10-31T15:00:00Z'), // 29 days ago: in 30 d
      account('g', '2026-10-30T15:00:00Z'), // 30 days ago: not in 30 d
      // never confirmed for more than 2 days: does not count (as the beta gate, 128)
      account('h', '2026-11-25T15:00:00Z', { email_confirmed_at: null }),
    ];
    const s = computeOwnerStats(input, NOW);
    expect(s.signups).toMatchObject({ today: 1, yesterday: 2, yesterday_by_now: 1, d7: 4, d30: 6 });
    expect(s.signups.series14).toHaveLength(14);
    expect(s.signups.series14.reduce((a: number, b: number) => a + b, 0)).toBe(5);
  });

  it('Live this week: Live rehearsals plus gigs with a Live pack, cancelled gigs and rehearsal events left out', () => {
    const input = empty();
    input.bands = [{ id: 'b', name: 'Real Band', created_at: '2026-01-01T00:00:00Z' }];
    input.rehearsalSessions = [
      { band_id: 'b', started_at: '2026-11-23T05:30:00Z' }, // Mon 00:30 NY: this week
      { band_id: 'b', started_at: '2026-11-23T04:30:00Z' }, // Sun 23:30 NY: last week
    ];
    input.weekGigs = [
      { id: 'ok', band_id: 'b', event_date: '2026-11-26', event_type: 'wedding', status: 'confirmed' },
      { id: 'cancelled', band_id: 'b', event_date: '2026-11-26', event_type: 'gig', status: 'cancelled' },
      { id: 'rehearsal', band_id: 'b', event_date: '2026-11-26', event_type: 'rehearsal', status: 'confirmed' },
      { id: 'no-pack', band_id: 'b', event_date: '2026-11-26', event_type: 'gig', status: 'confirmed' },
    ];
    input.livePackEventIds = ['ok', 'cancelled', 'rehearsal'];
    expect(computeOwnerStats(input, NOW).live_week).toEqual({ total: 2, rehearsals: 1, gigs: 1, since: '2026-11-23' });
  });

  it('Live this week: a gig that repeats counts on its nights, not on its first one', () => {
    const input = empty();
    input.bands = [{ id: 'b', name: 'Real Band', created_at: '2026-01-01T00:00:00Z' }];
    const weekly = (id: string, event_date: string, rule: object = {}, more: object = {}) =>
      ({ id, band_id: 'b', event_date, event_type: 'gig', status: 'confirmed', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1, ...rule }, ...more });
    input.weekGigs = [
      weekly('thursdays', '2026-10-01'),
      weekly('called-off', '2026-10-01', { skip_dates: ['2026-11-26'] }),
      weekly('ended', '2026-10-01', { until: '2026-11-19' }),
      weekly('cancelled', '2026-10-01', {}, { status: 'cancelled' }),
    ];
    input.livePackEventIds = input.weekGigs.map((g) => g.id);
    expect(computeOwnerStats(input, NOW).live_week).toEqual({ total: 1, rehearsals: 0, gigs: 1, since: '2026-11-23' });
  });

  it('beta seats and waitlist pass through; unknown sources stay null and are named', () => {
    const input = empty();
    input.capacity = { cap: 300, taken: 138, state: 'open' };
    input.waitlist = 12;
    input.errors = ['resend'];
    const s = computeOwnerStats(input, NOW);
    expect(s.beta).toEqual({ taken: 138, cap: 300, state: 'open', waitlist: 12 });
    expect(s.limits.email_month).toMatchObject({ used: null, limit: 50_000, level: 'unknown', source: null });
    expect(s.emails_24h).toBeNull();
    expect(s.errors).toEqual(['resend']);
  });

  it('carries no names, emails or ids', () => {
    const input = empty();
    input.bands = [{ id: 'band-uuid-1', name: 'Secret Band Name', created_at: '2026-11-29T15:00:00Z' }];
    input.accounts = [account('user-uuid-1', '2026-11-29T15:00:00Z', { email: 'private.person@gmail.com' })];
    input.memberships = [{ band_id: 'band-uuid-1', user_id: 'user-uuid-1' }];
    const out = computeOwnerStats(input, NOW);
    const body = JSON.stringify({ ...out, at_risk: { ...out.at_risk, names: [] }, band_sizes: null });
    for (const leak of ['band-uuid-1', 'Secret Band Name', 'user-uuid-1', 'private.person']) expect(body).not.toContain(leak);
    // Band names only in the at-risk list and the band sizes (asked by the owner 12-08), never people.
    expect(JSON.stringify(out)).not.toMatch(/user-uuid-1|private\.person|band-uuid-1/);
  });
});

describe('Supabase Pro limit for the 30-day users (11-30)', () => {
  it('the plan as the dashboard shows it: 250 GB egress a cycle, ~23 MB per monthly user', () => {
    expect(SUPABASE_PLAN).toEqual({ egressGbPerCycle: 250, mbPerMonthlyUser: 23 });
  });

  it('the limit is the egress divided by the usage per user, rounded down to the thousand: 10,000', () => {
    const exact = (SUPABASE_PLAN.egressGbPerCycle * 1000) / SUPABASE_PLAN.mbPerMonthlyUser; // ≈ 10,870
    expect(LIMITS.mau30d).toBe(10_000);
    expect(LIMITS.mau30d).toBeLessThanOrEqual(exact);
    expect(exact - LIMITS.mau30d).toBeLessThan(1000);
  });

  it('the answer carries the new limit, so old phone scripts show it without a new paste', () => {
    const input = empty();
    input.accounts = Array.from({ length: 85 }, (_, i) => account(`u${i}`, '2026-11-20T15:00:00Z', { last_sign_in_at: '2026-11-28T15:00:00Z' }));
    const out = computeOwnerStats(input, NOW);
    expect(out.limits.mau_30d).toEqual({ used: 85, limit: 10_000, level: 'ok' });
  });
});

describe('limit levels', () => {
  it('ok below 70%, warn from 70%, alert from 90%, unknown without a number', () => {
    expect(limitLevel(69, 100)).toBe('ok');
    expect(limitLevel(70, 100)).toBe('warn');
    expect(limitLevel(89, 100)).toBe('warn');
    expect(limitLevel(90, 100)).toBe('alert');
    expect(limitLevel(130, 100)).toBe('alert');
    expect(limitLevel(59, 85)).toBe('ok'); // 69.4%
    expect(limitLevel(60, 85)).toBe('warn'); // 70.6%
    expect(limitLevel(77, 85)).toBe('alert'); // 90.6%
    expect(limitLevel(null, 100)).toBe('unknown');
  });

  it('the dot shows the worst known level', () => {
    expect(worstLevel(['ok', 'warn'])).toBe('warn');
    expect(worstLevel(['unknown', 'alert', 'ok'])).toBe('alert');
    expect(worstLevel(['unknown', 'ok'])).toBe('ok');
    expect(worstLevel(['unknown'])).toBe('unknown');
  });

  it("reads Resend's timestamps (Postgres style or ISO)", () => {
    expect(parseResendDate('2026-11-29 14:02:11.674981+00')).toBe(Date.parse('2026-11-29T14:02:11.674Z'));
    expect(parseResendDate('2026-11-29T14:02:11.000Z')).toBe(Date.parse('2026-11-29T14:02:11Z'));
    expect(parseResendDate('nonsense')).toBeNaN();
    expect(parseResendDate(null)).toBeNaN();
  });

  it('the overall level is in the answer', () => {
    const input = empty();
    input.emailsMonth = { used: 36_000, source: 'header' };
    const s = computeOwnerStats(input, NOW);
    expect(s.limits.email_month).toMatchObject({ used: 36_000, limit: 50_000, level: 'warn' });
    expect(s.limits.level).toBe('warn');
  });
});

describe('Resend Pro: emails of the billing month (11-30)', () => {
  it('the plan is 50,000 emails a month, renewing on the 27th', () => {
    expect(RESEND_PLAN).toEqual({ monthlyEmails: 50_000, cycleDay: 27 });
  });

  it('the month starts on the most recent 27th, 00:00 UTC', () => {
    const start = (iso: string) => resendCycle(new Date(iso)).start.toISOString();
    const end = (iso: string) => resendCycle(new Date(iso)).end.toISOString();
    // The 26th: still the month that began on the 27th before.
    expect(start('2026-11-26T23:59:59Z')).toBe('2026-10-27T00:00:00.000Z');
    expect(end('2026-11-26T23:59:59Z')).toBe('2026-11-27T00:00:00.000Z');
    // The 27th from midnight UTC (still the 26th in New York): a new month.
    expect(start('2026-11-27T00:00:00Z')).toBe('2026-11-27T00:00:00.000Z');
    expect(start('2026-11-27T03:00:00Z')).toBe('2026-11-27T00:00:00.000Z');
    expect(end('2026-11-27T03:00:00Z')).toBe('2026-12-27T00:00:00.000Z');
    // The 1st of the next month, and across the new year.
    expect(start('2026-12-01T12:00:00Z')).toBe('2026-11-27T00:00:00.000Z');
    expect(start('2027-01-01T00:00:00Z')).toBe('2026-12-27T00:00:00.000Z');
    expect(end('2027-01-01T00:00:00Z')).toBe('2027-01-27T00:00:00.000Z');
    expect(start('2027-02-26T08:00:00Z')).toBe('2027-01-27T00:00:00.000Z');
  });

  it('measured against 50,000 with the same 70% / 90% levels, the month named in the answer', () => {
    const level = (used: number) => {
      const input = empty();
      input.emailsMonth = { used, source: 'list' };
      return computeOwnerStats(input, NOW).limits.email_month.level;
    };
    expect(level(34_999)).toBe('ok');
    expect(level(35_000)).toBe('warn');
    expect(level(44_999)).toBe('warn');
    expect(level(45_000)).toBe('alert');
    const input = empty();
    input.emailsMonth = { used: 412, source: 'list' };
    input.emails24h = 37;
    const s = computeOwnerStats(input, NOW);
    expect(s.limits.email_month).toEqual({
      used: 412, limit: 50_000, level: 'ok', since: '2026-11-27', renews: '2026-12-27', source: 'list',
    });
    // The last 24 h: information only, no limit (Pro has no daily limit).
    expect(s.emails_24h).toBe(37);
    expect(s.limits.level).toBe('ok');
  });

  it('phone scripts before v4.2 read email_24h: a dash there, never a number under a "24 h" label', () => {
    const input = empty();
    input.emailsMonth = { used: 412, source: 'header' };
    input.emails24h = 37;
    const s = computeOwnerStats(input, NOW);
    expect(s.limits.email_24h).toEqual({ used: null, limit: null, level: 'unknown' });
    // The overall dot of the old scripts still sees the monthly level.
    input.emailsMonth = { used: 46_000, source: 'header' };
    expect(computeOwnerStats(input, NOW).limits.level).toBe('alert');
  });

  it("reads Resend's monthly quota header only as a whole number", () => {
    expect(parseQuotaHeader('412')).toBe(412);
    expect(parseQuotaHeader(' 0 ')).toBe(0);
    expect(parseQuotaHeader('')).toBeNull();
    expect(parseQuotaHeader(null)).toBeNull();
    expect(parseQuotaHeader('-3')).toBeNull();
    expect(parseQuotaHeader('12.5')).toBeNull();
    expect(parseQuotaHeader('abc')).toBeNull();
  });
});

describe("counting Resend's emails (the list, newest first, or the quota header)", () => {
  const now = new Date('2026-11-30T15:00:00Z'); // the month began 2026-11-27 00:00 UTC
  type Row = { id: string; created_at: string };
  /** Emails every `stepMin` minutes going back from `from`, newest first. */
  const mails = (n: number, from: string, stepMin: number): Row[] =>
    Array.from({ length: n }, (_, i) => ({ id: `e${i}`, created_at: new Date(Date.parse(from) - i * stepMin * 60_000).toISOString() }));
  const pager = (rows: Row[], header: string | null = null) => {
    const calls: string[] = [];
    const fetchPage = async (after: string) => {
      calls.push(after);
      const at = after ? rows.findIndex((r) => r.id === after) + 1 : 0;
      const page = rows.slice(at, at + 100);
      return { rows: page, hasMore: at + 100 < rows.length, monthlyQuota: header };
    };
    return { calls, fetchPage };
  };

  it('without the header: pages back to the start of the month', async () => {
    // One email an hour from now back to 5 days ago: 87 in this month (since 27 Nov 00:00), 24 in 24 h.
    const rows = mails(120, '2026-11-30T14:30:00Z', 60);
    const p = pager(rows);
    const c = await countResendEmails({ now, fetchPage: p.fetchPage });
    const cycleStart = Date.parse('2026-11-27T00:00:00Z');
    expect(c).toEqual({
      d24h: 24,
      month: rows.filter((r) => Date.parse(r.created_at) >= cycleStart).length,
      source: 'list',
    });
    expect(c?.month).toBe(87);
    // The first page already reaches back past the 27th.
    expect(p.calls).toEqual(['']);
  });

  it('with a plausible header: one page is enough, the header is the month', async () => {
    const p = pager(mails(300, '2026-11-30T14:30:00Z', 10), '1250');
    const c = await countResendEmails({ now, fetchPage: p.fetchPage });
    // 10-minute steps: 142 in 24 h, so two pages for the 24 h count.
    expect(c).toEqual({ d24h: 142, month: 1250, source: 'header' });
    expect(p.calls).toEqual(['', 'e99']);
  });

  it('a header lower than the emails already seen this month is not trusted', async () => {
    const p = pager(mails(50, '2026-11-30T14:30:00Z', 60), '3');
    const c = await countResendEmails({ now, fetchPage: p.fetchPage });
    expect(c).toEqual({ d24h: 24, month: 50, source: 'list' });
  });

  it('stops at the page cap and says the month is at least that many', async () => {
    const p = pager(mails(1000, '2026-11-30T14:30:00Z', 1));
    const c = await countResendEmails({ now, fetchPage: p.fetchPage, maxPages: 3 });
    expect(c).toEqual({ d24h: 300, month: 300, source: 'list_capped' });
    expect(p.calls).toHaveLength(3);
  });

  it('an unreadable page gives no number at all', async () => {
    expect(await countResendEmails({ now, fetchPage: async () => null })).toBeNull();
  });

  it('a short list, read to the end, is the whole month', async () => {
    const p = pager(mails(3, '2026-11-30T14:30:00Z', 60));
    expect(await countResendEmails({ now, fetchPage: p.fetchPage })).toEqual({ d24h: 3, month: 3, source: 'list' });
  });
});

describe('the token', () => {
  it('compares only a long enough, matching token', () => {
    expect(tokenMatches(TOKEN, TOKEN)).toBe(true);
    expect(tokenMatches(TOKEN.slice(0, -1) + 'b', TOKEN)).toBe(false);
    expect(tokenMatches(TOKEN + 'a', TOKEN)).toBe(false);
    expect(tokenMatches('', '')).toBe(false); // no secret set: nobody gets in
    expect(tokenMatches('short', 'short')).toBe(false); // a weak secret is refused
    expect(tokenMatches(null, TOKEN)).toBe(false);
  });

  it('reads the token from x-owner-token or a Bearer header, never from the URL', () => {
    expect(presentedToken(new Request('https://x/owner-stats', { headers: { 'x-owner-token': TOKEN } }))).toBe(TOKEN);
    expect(presentedToken(new Request('https://x/owner-stats', { headers: { Authorization: `Bearer ${TOKEN}` } }))).toBe(TOKEN);
    expect(presentedToken(new Request(`https://x/owner-stats?token=${TOKEN}`))).toBe(null);
  });

  it('a wrong or missing token gets 404 and reads nothing', async () => {
    const load = vi.fn(async () => empty());
    const handle = ownerStatsHandler({ token: () => TOKEN, load, now: () => NOW });
    const wrong = await handle(new Request('https://x/owner-stats', { headers: { 'x-owner-token': 'b'.repeat(48) } }));
    const missing = await handle(new Request('https://x/owner-stats'));
    const unset = await ownerStatsHandler({ token: () => undefined, load, now: () => NOW })(
      new Request('https://x/owner-stats', { headers: { 'x-owner-token': '' } }),
    );
    for (const res of [wrong, missing, unset]) {
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain('signups');
    }
    expect(load).not.toHaveBeenCalled();
  });

  it("the partner's own token gets in too; either one unset or short lets nobody in with it", async () => {
    const PARTNER = 'p'.repeat(48);
    const load = vi.fn(async () => empty());
    const ask = (handle: (r: Request) => Promise<Response>, t: string) =>
      handle(new Request('https://x/owner-stats', { headers: { 'x-owner-token': t } })).then((r) => r.status);
    const both = ownerStatsHandler({ token: () => [TOKEN, PARTNER], load, now: () => NOW });
    expect(await ask(both, TOKEN)).toBe(200);
    expect(await ask(both, PARTNER)).toBe(200);
    expect(await ask(both, 'b'.repeat(48))).toBe(404);
    // Partner revoked (secret unset): the owner still gets in, the old partner token does not.
    const ownerOnly = ownerStatsHandler({ token: () => [TOKEN, undefined], load, now: () => NOW });
    expect(await ask(ownerOnly, TOKEN)).toBe(200);
    expect(await ask(ownerOnly, PARTNER)).toBe(404);
    // A weak or empty secret never opens the door, even next to a good one.
    const weak = ownerStatsHandler({ token: () => [TOKEN, 'short', ''], load, now: () => NOW });
    expect(await ask(weak, 'short')).toBe(404);
    expect(await ask(weak, '')).toBe(404);
    expect(await ask(ownerStatsHandler({ token: () => [], load, now: () => NOW }), TOKEN)).toBe(404);
  });

  it('the right token gets the JSON, private and cached for 60 s', async () => {
    let t = NOW.getTime();
    const load = vi.fn(async () => empty());
    const handle = ownerStatsHandler({ token: () => TOKEN, load, now: () => new Date(t) });
    const req = () => new Request('https://x/owner-stats', { headers: { 'x-owner-token': TOKEN } });
    const first = await handle(req());
    expect(first.status).toBe(200);
    expect(first.headers.get('Cache-Control')).toBe('private, max-age=60');
    expect((await first.json()).today).toBe('2026-11-29');
    t += 30_000;
    await handle(req());
    expect(load).toHaveBeenCalledTimes(1);
    t += 31_000;
    await handle(req());
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('a failed read answers 503 without the error, and is not cached', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const load = vi.fn(async (): Promise<OwnerStatsInput> => {
      throw new Error('Server is missing its secret key sb_secret_xyz');
    });
    const handle = ownerStatsHandler({ token: () => TOKEN, load, now: () => NOW });
    const req = () => new Request('https://x/owner-stats', { headers: { 'x-owner-token': TOKEN } });
    const res = await handle(req());
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain('sb_secret');
    await handle(req());
    expect(load).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  it('only GET (and HEAD)', async () => {
    const load = vi.fn(async () => empty());
    const res = await ownerStatsHandler({ token: () => TOKEN, load, now: () => NOW })(
      new Request('https://x/owner-stats', { method: 'POST', headers: { 'x-owner-token': TOKEN } }),
    );
    expect(res.status).toBe(405);
    expect(load).not.toHaveBeenCalled();
  });
});

describe('the edge function', () => {
  it('reads only: no insert, update, upsert, delete or write RPC', () => {
    expect(edgeIndex).not.toMatch(/\.(insert|update|upsert|delete)\(/);
    const rpcs = [...edgeIndex.matchAll(/\.rpc\(\s*["'`]([a-z_]+)/g)].map((m) => m[1]);
    // Both read only: the site's seat counter and the owner's client-event counts (228).
    expect(rpcs.sort()).toEqual(['bw_capacity_status', 'bw_owner_client_events']);
  });

  it("takes the partner's token from its own secret, OWNER_STATS_PARTNER_TOKEN", () => {
    expect(edgeIndex).toContain('Deno.env.get("OWNER_STATS_PARTNER_TOKEN")');
  });

  it('takes its token from the OWNER_STATS_TOKEN secret', () => {
    expect(edgeIndex).toContain('Deno.env.get("OWNER_STATS_TOKEN")');
  });
});


describe('activation within 48 h', () => {
  // NOW = Sun 29 Nov 14:30 NY. 7 d = Mon 23 Nov onwards.
  const base = () => {
    const input = empty();
    input.bands = [
      { id: 'mine', name: 'Brand New', created_at: '2026-11-24T16:00:00Z', created_by: 'creator' },
      { id: 'mirage', name: 'Mirage Music', created_at: '2026-01-01T00:00:00Z', created_by: 'someone' },
      { id: 'gb', name: 'GB Admin Band', created_at: '2026-01-01T00:00:00Z', created_by: 'owner' },
    ];
    return input;
  };

  it('creator who adds a first gig within 48 h: activated', () => {
    const input = base();
    input.accounts = [account('creator', '2026-11-24T15:00:00Z')];
    input.memberships = [{ band_id: 'mine', user_id: 'creator', joined_at: '2026-11-24T16:00:00Z' }];
    input.bandEvents = [{ band_id: 'mine', created_at: '2026-11-25T20:00:00Z' }];
    expect(computeOwnerStats(input, NOW).activation_48h).toEqual({ activated: 1, signups: 1 });
  });

  it('first event after 48 h, or a band joined after 48 h: not activated', () => {
    const input = base();
    input.accounts = [account('creator', '2026-11-24T15:00:00Z'), account('late-joiner', '2026-11-23T15:00:00Z')];
    input.memberships = [
      { band_id: 'mine', user_id: 'creator', joined_at: '2026-11-24T16:00:00Z' },
      { band_id: 'mirage', user_id: 'late-joiner', joined_at: '2026-11-26T15:00:01Z' },
    ];
    input.bandEvents = [
      { band_id: 'mine', created_at: '2026-11-26T15:00:01Z' },
      { band_id: 'mirage', created_at: '2026-10-01T00:00:00Z' },
    ];
    expect(computeOwnerStats(input, NOW).activation_48h).toEqual({ activated: 0, signups: 2 });
  });

  it('joining a real band that already has events counts; a test band does not; no band does not', () => {
    const input = base();
    input.accounts = [account('joiner', '2026-11-27T15:00:00Z'), account('tester-too', '2026-11-27T15:00:00Z'), account('loner', '2026-11-27T15:00:00Z')];
    input.memberships = [
      { band_id: 'mirage', user_id: 'joiner', joined_at: '2026-11-28T10:00:00Z' },
      { band_id: 'gb', user_id: 'tester-too', joined_at: '2026-11-27T16:00:00Z' },
    ];
    input.bandEvents = [
      { band_id: 'mirage', created_at: '2026-10-01T00:00:00Z' },
      { band_id: 'gb', created_at: '2026-10-01T00:00:00Z' },
    ];
    // tester-too is only in a test band: a test account, out of both numbers.
    expect(computeOwnerStats(input, NOW).activation_48h).toEqual({ activated: 1, signups: 2 });
  });

  it('only sign-ups of the last 7 New York days are in it', () => {
    const input = base();
    input.accounts = [account('old', '2026-11-23T04:59:00Z')]; // Sun 22 Nov 23:59 NY
    input.memberships = [{ band_id: 'mirage', user_id: 'old', joined_at: '2026-11-23T05:00:00Z' }];
    input.bandEvents = [{ band_id: 'mirage', created_at: '2026-10-01T00:00:00Z' }];
    expect(computeOwnerStats(input, NOW).activation_48h).toEqual({ activated: 0, signups: 0 });
  });
});

describe('bands at risk (14 days quiet)', () => {
  it('lists real, quiet bands older than 14 days, by name, sorted', () => {
    const input = empty();
    input.bands = [
      { id: 'quiet', name: 'Zebra Quiet', created_at: '2026-10-01T00:00:00Z' },
      { id: 'quiet2', name: 'Alpha Quiet', created_at: '2026-10-01T00:00:00Z' },
      { id: 'busy', name: 'Busy Band', created_at: '2026-10-01T00:00:00Z' },
      { id: 'young', name: 'Too Young', created_at: '2026-11-20T00:00:00Z' },
      { id: 'gb', name: 'GB Admin Band', created_at: '2026-01-01T00:00:00Z' },
      { id: 'edge', name: 'Edge Band', created_at: '2026-10-01T00:00:00Z' },
    ];
    input.activity = [
      { band_id: 'busy', at: '2026-11-28T15:00:00Z' },
      { band_id: 'quiet', at: '2026-11-16T04:59:00Z' }, // Sun 15 Nov, 23:59 NY: before the 14 days
      { band_id: 'edge', at: '2026-11-16T05:00:00Z' }, // Mon 16 Nov 00:00 NY: first of the 14 days
    ];
    const s = computeOwnerStats(input, NOW);
    expect(s.at_risk).toEqual({ count: 2, names: ['Alpha Quiet', 'Zebra Quiet'] });
  });

  it('a Live rehearsal is activity too; an unknown band source leaves the count null', () => {
    const input = empty();
    input.bands = [{ id: 'b', name: 'Rehearsing', created_at: '2026-10-01T00:00:00Z' }];
    input.rehearsalSessions = [{ band_id: 'b', started_at: '2026-11-20T23:00:00Z' }];
    expect(computeOwnerStats(input, NOW).at_risk.count).toBe(0);
    const broken = empty();
    broken.bands = [{ id: 'b', name: 'Rehearsing', created_at: '2026-10-01T00:00:00Z' }];
    broken.errors = ['chat'];
    expect(computeOwnerStats(broken, NOW).at_risk).toEqual({ count: null, names: [] });
  });
});

describe('where sign-ups come from (7 d)', () => {
  it('by language and by platform, unknown when there is nothing', () => {
    const input = empty();
    input.accounts = [
      account('a', '2026-11-28T15:00:00Z'),
      account('b', '2026-11-27T15:00:00Z'),
      account('c', '2026-11-26T15:00:00Z'),
      account('old', '2026-11-01T15:00:00Z'),
      account('t', '2026-11-28T15:00:00Z', { email: 't@example.com' }),
    ];
    input.languages = [
      { id: 'a', preferred_language: 'it' },
      { id: 'b', preferred_language: 'EN' },
      { id: 'old', preferred_language: 'es' },
      { id: 't', preferred_language: 'de' },
    ];
    input.devices = [
      { user_id: 'a', platform: 'ios', updated_at: '2026-11-28T16:00:00Z' },
      { user_id: 'a', platform: 'android', updated_at: '2026-11-28T15:30:00Z' },
      { user_id: 'b', platform: 'web', updated_at: '2026-11-27T16:00:00Z' },
      { user_id: 't', platform: 'android', updated_at: '2026-11-28T16:00:00Z' },
    ];
    expect(computeOwnerStats(input, NOW).sources_7d).toEqual({
      languages: { it: 1, en: 1, unknown: 1 },
      platforms: { ios: 1, web: 1, unknown: 1 },
    });
  });
});

describe('record day and pending invites', () => {
  it('a star when today beats every earlier New York day', () => {
    const input = empty();
    input.accounts = [
      account('p1', '2026-11-10T15:00:00Z'),
      account('p2', '2026-11-10T16:00:00Z'),
      account('t1', '2026-11-29T15:00:00Z'),
      account('t2', '2026-11-29T16:00:00Z'),
    ];
    expect(computeOwnerStats(input, NOW).signups).toMatchObject({ record_today: false, best_day: { day: '2026-11-10', count: 2 } });
    input.accounts.push(account('t3', '2026-11-29T17:00:00Z'));
    expect(computeOwnerStats(input, NOW).signups.record_today).toBe(true);
  });

  it('no star on an empty day, nor for the very first day with nothing before it', () => {
    const input = empty();
    expect(computeOwnerStats(input, NOW).signups).toMatchObject({ record_today: false, best_day: null });
    input.accounts = [account('first', '2026-11-29T15:00:00Z')];
    expect(computeOwnerStats(input, NOW).signups.record_today).toBe(false);
  });

  it('test sign-ups never make a record', () => {
    const input = empty();
    input.accounts = [account('p1', '2026-11-10T15:00:00Z'), account('t', '2026-11-29T15:00:00Z', { email: 'a@example.com' }), account('t2', '2026-11-29T16:00:00Z', { email: 'b@example.com' })];
    expect(computeOwnerStats(input, NOW).signups.record_today).toBe(false);
  });

  it('pending invites: live ones of real bands, to real addresses', () => {
    const input = empty();
    input.bands = [
      { id: 'real', name: 'Real', created_at: '2026-01-01T00:00:00Z' },
      { id: 'gb', name: 'GB Admin Band', created_at: '2026-01-01T00:00:00Z' },
    ];
    input.invites = [
      { band_id: 'real', email: 'drummer@gmail.com', expires_at: '2026-12-01T00:00:00Z' },
      { band_id: 'real', email: 'bass@gmail.com', expires_at: null },
      { band_id: 'real', email: 'gone@gmail.com', expires_at: '2026-11-28T00:00:00Z' },
      { band_id: 'gb', email: 'friend@gmail.com', expires_at: null },
      { band_id: 'real', email: 'qa@example.com', expires_at: null },
    ];
    expect(computeOwnerStats(input, NOW).invites_pending).toBe(2);
    input.errors = ['invites'];
    expect(computeOwnerStats(input, NOW).invites_pending).toBe(null);
  });
});


// v4 (11-30): the owner asked for the totals since the start, the active
// users, the app's errors and who comes back. Added fields only: `v` stays 1
// so the scripts already on the phones keep working.
describe('totals since the start', () => {
  const base = () => {
    const input = empty();
    input.bands = [
      { id: 'mirage', name: 'Mirage Music', created_at: '2026-01-10T15:00:00Z' },
      { id: 'quiet', name: 'Quiet Ones', created_at: '2026-03-01T15:00:00Z' },
      { id: 'new', name: 'The Newcomers', created_at: '2026-11-29T16:00:00Z' },
      { id: 'gb', name: 'GB Admin Band', created_at: '2026-01-01T15:00:00Z' },
    ];
    input.accounts = [
      account('old-singer', '2026-01-10T15:00:00Z'),
      account('old-solo', '2026-02-01T15:00:00Z'), // real, in no band
      account('today', '2026-11-29T16:00:00Z'),
      account('tester', '2026-01-01T15:00:00Z'), // only in a test band
      account('both', '2026-01-05T15:00:00Z'), // test band + Mirage: real
      account('qa', '2026-06-01T15:00:00Z', { email: 'qa@example.com' }),
      account('ghost', '2026-06-01T15:00:00Z', { is_anonymous: true, email: null }),
      account('never-confirmed', '2026-09-01T15:00:00Z', { email_confirmed_at: null }),
    ];
    input.memberships = [
      { band_id: 'mirage', user_id: 'old-singer' },
      { band_id: 'new', user_id: 'today' },
      { band_id: 'gb', user_id: 'tester' },
      { band_id: 'gb', user_id: 'both' },
      { band_id: 'mirage', user_id: 'both' },
      { band_id: 'gb', user_id: 'never-confirmed' },
    ];
    input.activity = [
      { band_id: 'mirage', user_id: 'old-singer', at: '2026-11-27T15:00:00Z' },
      { band_id: 'gb', user_id: 'tester', at: '2026-11-28T15:00:00Z' },
    ];
    return input;
  };

  it('real accounts and real bands of all time, test ones left out', () => {
    const s = computeOwnerStats(base(), NOW);
    // old-singer, old-solo, today, both. Not: tester, qa, ghost, never-confirmed.
    expect(s.totals.accounts).toBe(4);
    expect(s.totals.bands).toBe(3); // Mirage, Quiet Ones, The Newcomers
  });

  it('of which in at least one real band, and bands active in the last 7 days', () => {
    const s = computeOwnerStats(base(), NOW);
    expect(s.totals.accounts_in_band).toBe(3); // old-solo is in none
    expect(s.totals.bands_active_7d).toBe(1); // Mirage
    expect(s.totals.bands_active_7d).toBe(s.active_bands_7d);
  });

  it('the total is the same count as the daily sign-ups, added up', () => {
    const input = base();
    input.accounts.push(account('fresh-unconfirmed', '2026-11-29T15:00:00Z', { email_confirmed_at: null }));
    const s = computeOwnerStats(input, NOW);
    expect(s.signups.today).toBe(2);
    expect(s.totals.accounts).toBe(5); // counts until its 2 days run out, as in the daily numbers
  });

  it('a source that could not be read leaves its totals unknown, never a wrong zero', () => {
    const noAccounts = base();
    noAccounts.accounts = [];
    noAccounts.errors = ['accounts'];
    expect(computeOwnerStats(noAccounts, NOW).totals).toMatchObject({ accounts: null, accounts_in_band: null });
    const noBands = base();
    noBands.bands = [];
    noBands.errors = ['bands'];
    expect(computeOwnerStats(noBands, NOW).totals).toMatchObject({ bands: null, bands_active_7d: null, accounts_in_band: null });
    const noMembers = base();
    noMembers.memberships = [];
    noMembers.errors = ['members'];
    const t = computeOwnerStats(noMembers, NOW).totals;
    expect(t.accounts_in_band).toBe(null);
    expect(t.bands).toBe(3);
  });
});

describe('active users (7 and 30 days)', () => {
  // NOW = Sun 29 Nov 14:30 NY. 7 d = from Mon 23 Nov; 30 d = from Sat 31 Oct.
  const base = () => {
    const input = empty();
    input.bands = [
      { id: 'mirage', name: 'Mirage Music', created_at: '2026-01-10T15:00:00Z' },
      { id: 'gb', name: 'GB Admin Band', created_at: '2026-01-01T15:00:00Z' },
    ];
    input.accounts = [
      account('signed-in', '2026-01-10T15:00:00Z', { last_sign_in_at: '2026-11-28T15:00:00Z' }),
      account('chatted', '2026-01-10T15:00:00Z'),
      account('opened-app', '2026-01-10T15:00:00Z'),
      account('last-month', '2026-01-10T15:00:00Z', { last_sign_in_at: '2026-11-10T15:00:00Z' }),
      account('gone', '2026-01-10T15:00:00Z', { last_sign_in_at: '2026-09-01T15:00:00Z' }),
      account('tester', '2026-01-01T15:00:00Z', { last_sign_in_at: '2026-11-29T15:00:00Z' }),
    ];
    input.memberships = [
      { band_id: 'mirage', user_id: 'signed-in' },
      { band_id: 'gb', user_id: 'tester' },
    ];
    input.activity = [
      { band_id: 'mirage', user_id: 'chatted', at: '2026-11-25T15:00:00Z' },
      { user_id: 'opened-app', at: '2026-11-23T05:00:00Z' }, // the first minute of the 7 days
      { band_id: 'mirage', user_id: 'last-month', at: '2026-11-22T15:00:00Z' }, // 8 days ago
      { band_id: 'gb', user_id: 'tester', at: '2026-11-29T15:00:00Z' },
      { band_id: 'mirage', user_id: 'deleted-account', at: '2026-11-29T15:00:00Z' },
      { band_id: 'mirage', at: '2026-11-29T15:00:00Z' }, // an edit with no person
    ];
    return input;
  };

  it('real people with a sign-in or an action of their own in the window', () => {
    const s = computeOwnerStats(base(), NOW);
    expect(s.active_users).toEqual({ d7: 3, d30: 4 }); // 7 d: signed-in, chatted, opened-app; 30 d: + last-month
  });

  it('30 days is the same number as the MAU limit', () => {
    const s = computeOwnerStats(base(), NOW);
    expect(s.active_users.d30).toBe(s.limits.mau_30d.used);
  });

  it('unknown when the accounts could not be read', () => {
    const input = base();
    input.accounts = [];
    input.errors = ['accounts'];
    expect(computeOwnerStats(input, NOW).active_users).toEqual({ d7: null, d30: null });
  });
});

describe("who comes back: last week's sign-ups active in the last 7 days", () => {
  // Last week = 8 to 14 days ago = Mon 16 to Sun 22 Nov (New York days).
  const base = () => {
    const input = empty();
    input.bands = [{ id: 'gb', name: 'GB Admin Band', created_at: '2026-01-01T15:00:00Z' }];
    input.accounts = [
      account('came-back', '2026-11-17T15:00:00Z', { last_sign_in_at: '2026-11-26T15:00:00Z' }),
      account('came-back-chat', '2026-11-22T15:00:00Z', { last_sign_in_at: '2026-11-22T15:00:00Z' }),
      account('never-again', '2026-11-18T15:00:00Z', { last_sign_in_at: '2026-11-18T15:00:00Z' }),
      account('first-minute', '2026-11-16T05:00:00Z', { last_sign_in_at: '2026-11-16T05:00:00Z' }),
      account('too-old', '2026-11-16T04:59:00Z', { last_sign_in_at: '2026-11-28T15:00:00Z' }), // Sun 15 Nov in New York
      account('this-week', '2026-11-23T05:00:00Z', { last_sign_in_at: '2026-11-28T15:00:00Z' }),
      account('tester', '2026-11-19T15:00:00Z', { last_sign_in_at: '2026-11-28T15:00:00Z' }),
      account('unconfirmed', '2026-11-19T15:00:00Z', { email_confirmed_at: null, last_sign_in_at: '2026-11-28T15:00:00Z' }),
    ];
    input.memberships = [{ band_id: 'gb', user_id: 'tester' }];
    input.activity = [{ user_id: 'came-back-chat', at: '2026-11-27T15:00:00Z' }];
    return input;
  };

  it("counts last week's real sign-ups and how many were seen since", () => {
    const s = computeOwnerStats(base(), NOW);
    // In: came-back, came-back-chat, never-again, first-minute. Back: the first two.
    expect(s.returning).toEqual({ active: 2, signups: 4, from: '2026-11-16', to: '2026-11-22' });
  });

  it('the sign-in of the sign-up day itself is not coming back', () => {
    const input = base();
    input.accounts = [account('only-day-one', '2026-11-22T23:00:00Z', { last_sign_in_at: '2026-11-22T23:05:00Z' })];
    expect(computeOwnerStats(input, NOW).returning).toMatchObject({ active: 0, signups: 1 });
  });

  it('unknown when the accounts could not be read', () => {
    const input = base();
    input.accounts = [];
    input.errors = ['accounts'];
    expect(computeOwnerStats(input, NOW).returning).toMatchObject({ active: null, signups: null });
  });
});

describe('app errors in the last 24 hours (client_errors, 174)', () => {
  const report = (created_at: string, route: string | null = 'Stage', platform: string | null = 'ios', app_version: string | null = '1.0.18') => ({
    created_at,
    route,
    platform,
    app_version,
  });

  it('counts the last 24 hours against the 24 before, with the screen and version hit most', () => {
    const input = empty();
    input.clientErrors = [
      report('2026-11-29T19:00:00Z', 'Stage', 'ios'),
      report('2026-11-29T10:00:00Z', 'Stage', 'android'),
      report('2026-11-28T19:31:00Z', 'Gig', 'ios', '1.0.17'),
      report('2026-11-28T19:30:00Z', 'Gig', 'ios'), // exactly 24 h ago: the day before
      report('2026-11-28T08:00:00Z', 'Home', 'web'),
      report('2026-11-27T19:00:00Z', 'Home', 'web'), // older than 48 h
      report('2026-11-29T20:00:00Z', 'Home', 'web'), // a clock ahead of ours
    ];
    const s = computeOwnerStats(input, NOW);
    expect(s.app_errors_24h).toEqual({
      count: 3,
      prev_24h: 2,
      top_screen: { name: 'Stage', count: 2 },
      top_version: { name: '1.0.18', count: 2 },
      platforms: { ios: 2, android: 1 },
    });
  });

  it('a quiet day is a zero, with nothing on top', () => {
    const s = computeOwnerStats(empty(), NOW);
    expect(s.app_errors_24h).toEqual({ count: 0, prev_24h: 0, top_screen: null, top_version: null, platforms: {} });
  });

  it('a report with no screen, version or platform still counts', () => {
    const input = empty();
    input.clientErrors = [report('2026-11-29T19:00:00Z', null, null, null), report('2026-11-29T18:00:00Z', '  ', null, null)];
    const s = computeOwnerStats(input, NOW);
    expect(s.app_errors_24h).toMatchObject({ count: 2, top_screen: null, top_version: null, platforms: { unknown: 2 } });
  });

  it('unknown when the reports could not be read', () => {
    const input = empty();
    input.errors = ['app_errors'];
    const s = computeOwnerStats(input, NOW);
    expect(s.app_errors_24h).toMatchObject({ count: null, prev_24h: null, top_screen: null });
    expect(s.errors).toContain('app_errors');
  });

  it('only short screen and version names go out, never a message or a stack', () => {
    const input = empty();
    input.clientErrors = [
      { ...report('2026-11-29T19:00:00Z', 'S'.repeat(200), 'ios', 'v'.repeat(200)), message: 'secret text', stack: 'at secret' } as never,
    ];
    const s = computeOwnerStats(input, NOW);
    expect(s.app_errors_24h.top_screen?.name.length).toBeLessThanOrEqual(40);
    expect(s.app_errors_24h.top_version?.name.length).toBeLessThanOrEqual(40);
    expect(JSON.stringify(s)).not.toMatch(/secret/);
  });

  it('the function reads the reports without their message or stack, and only reads', () => {
    const select = /from\("client_errors"\)\s*\.select\("([^"]+)"\)/.exec(edgeIndex);
    expect(select?.[1].split(',').sort()).toEqual(['app_version', 'created_at', 'platform', 'route']);
    expect(edgeIndex).not.toMatch(/client_error_counters/);
  });
});

describe('v4 keeps the answer the phones already read', () => {
  it('same version, same fields as before, the new ones beside them', () => {
    const s = computeOwnerStats(empty(), NOW);
    expect(s.v).toBe(1);
    for (const key of ['signups', 'bands', 'active_bands_7d', 'activation_48h', 'at_risk', 'sources_7d', 'invites_pending', 'beta', 'live_week', 'limits', 'excluded', 'errors']) {
      expect(s).toHaveProperty(key);
    }
    for (const key of ['totals', 'active_users', 'returning', 'app_errors_24h']) expect(s).toHaveProperty(key);
  });
});

describe('the owner\'s extra numbers (12-08): platforms, bands, clients, gig pages, plans', () => {
  const bands = () => [
    { id: 'real1', name: 'The Hudson Line', created_at: '2026-10-01T15:00:00Z' },
    { id: 'real2', name: 'Brooklyn Brass', created_at: '2026-10-02T15:00:00Z' },
    { id: 'real3', name: 'Solo Act', created_at: '2026-10-03T15:00:00Z' },
    { id: 'gb', name: 'GB Admin Band', created_at: '2026-01-01T15:00:00Z' },
  ];

  describe('iOS and Android people', () => {
    const base = () => {
      const input = empty();
      input.bands = bands();
      input.accounts = [
        account('opens-ios', '2026-11-01T15:00:00Z', { signup_platform: 'web' }),
        account('token-android', '2026-11-01T15:00:00Z'),
        account('signed-up-ios', '2026-11-01T15:00:00Z', { signup_platform: 'ios' }),
        account('web-only', '2026-11-01T15:00:00Z', { signup_platform: 'web' }),
        account('nothing', '2026-11-01T15:00:00Z'),
        account('switched', '2026-11-01T15:00:00Z', { signup_platform: 'ios' }),
        account('tester', '2026-11-01T15:00:00Z', { signup_platform: 'ios' }),
      ];
      input.memberships = [{ band_id: 'gb', user_id: 'tester' }];
      input.devices = [
        { user_id: 'token-android', platform: 'android', updated_at: '2026-09-01T15:00:00Z' },
        { user_id: 'tester', platform: 'ios', updated_at: '2026-11-28T15:00:00Z' },
      ];
      input.presence = [
        { user_id: 'opens-ios', platform: 'ios', app_version: '1.0.24', last_seen_at: '2026-11-28T15:00:00Z' },
        { user_id: 'opens-ios', platform: 'web', app_version: null, last_seen_at: '2026-11-29T15:00:00Z' },
        { user_id: 'switched', platform: 'ios', app_version: '1.0.23', last_seen_at: '2026-11-10T15:00:00Z' },
        { user_id: 'switched', platform: 'android', app_version: '1.0.24', last_seen_at: '2026-11-27T15:00:00Z' },
        { user_id: 'tester', platform: 'ios', app_version: '1.0.24', last_seen_at: '2026-11-29T15:00:00Z' },
        { user_id: 'old-ios', platform: 'ios', app_version: '1.0.20', last_seen_at: '2026-10-01T15:00:00Z' },
      ];
      return input;
    };

    it('each real person once, on the phone app they use (app opens, then push token, then sign-up); web only when nothing native', () => {
      const s = computeOwnerStats(base(), NOW);
      // ios: opens-ios, signed-up-ios · android: token-android, switched (latest native open) · web: web-only · unknown: nothing
      expect(s.platforms.people).toEqual({ ios: 2, android: 2, web: 1, unknown: 1 });
      expect(s.platforms.exact).toBe(true);
    });

    it('the last 30 days: real people who opened each app, and how many run the newest version', () => {
      const s = computeOwnerStats(base(), NOW);
      expect(s.platforms.d30).toEqual({ ios: 2, android: 1, web: 1 });
      expect(s.platforms.versions).toEqual({ ios: { name: '1.0.24', count: 1 }, android: { name: '1.0.24', count: 1 } });
    });

    it('before the app reports its opens: no 30-day split, and the totals say they are an estimate', () => {
      const input = base();
      input.presence = [];
      const s = computeOwnerStats(input, NOW);
      expect(s.platforms.exact).toBe(false);
      expect(s.platforms.d30).toBeNull();
      expect(s.platforms.versions).toEqual({ ios: null, android: null });
      // opens-ios has only a web sign-up now: web
      expect(s.platforms.people).toEqual({ ios: 2, android: 1, web: 2, unknown: 1 });
    });

    it('an unreadable source leaves its part unknown, and is named', () => {
      const input = base();
      input.errors = ['presence'];
      input.presence = [];
      expect(computeOwnerStats(input, NOW).platforms.d30).toBeNull();
      const noAccounts = base();
      noAccounts.errors = ['accounts'];
      expect(computeOwnerStats(noAccounts, NOW).platforms.people).toBeNull();
    });
  });

  it('bands with two or more people, out of the real bands', () => {
    const input = empty();
    input.bands = bands();
    input.accounts = ['a', 'b', 'c', 'd'].map((id) => account(id, '2026-10-01T15:00:00Z'));
    input.memberships = [
      { band_id: 'real1', user_id: 'a' },
      { band_id: 'real1', user_id: 'b' },
      { band_id: 'real2', user_id: 'c' },
      { band_id: 'real2', user_id: 'c' },
      { band_id: 'real3', user_id: 'd' },
      { band_id: 'gb', user_id: 'a' },
      { band_id: 'gb', user_id: 'd' },
    ];
    expect(computeOwnerStats(input, NOW).multi_member_bands).toMatchObject({ count: 1, of: 3 });
    input.errors = ['members'];
    expect(computeOwnerStats(input, NOW).multi_member_bands).toEqual({ count: null, of: null, active_7d: null });
  });

  it('founding bands: real bands with at least one event so far, and the founder plans granted', () => {
    const input = empty();
    input.bands = bands();
    input.eventBandIds = ['real1', 'real3', 'gb', 'real1'];
    input.founders = [
      { band_id: 'real1', ended_at: null },
      { band_id: 'real2', ended_at: '2026-11-01T15:00:00Z' },
      { band_id: 'gb', ended_at: null },
    ];
    expect(computeOwnerStats(input, NOW).founding).toEqual({ candidates: 2, granted: 1 });
    input.errors = ['event_bands', 'founders'];
    expect(computeOwnerStats(input, NOW).founding).toEqual({ candidates: null, granted: null });
  });

  describe('client events this month', () => {
    const base = () => {
      const input = empty();
      input.bands = bands();
      input.clientEvents = [
        { band_id: 'real1', client_events: 3 },
        { band_id: 'real2', client_events: 1 },
        { band_id: 'real3', client_events: 0 },
        { band_id: 'gb', client_events: 9 },
      ];
      return input;
    };

    it('events sent to clients, how many bands, and how many free bands are past the Free limit (1 until the plan says)', () => {
      expect(computeOwnerStats(base(), NOW).client_events).toEqual({ events: 4, bands: 2, over_free: 1, free_limit: 1 });
    });

    it('the limit comes from the free plan when set; a band on a paid plan is never over it', () => {
      const input = base();
      input.freeClientEventsLimit = 2;
      input.clientEvents.push({ band_id: 'real2', client_events: 0 });
      expect(computeOwnerStats(input, NOW).client_events).toMatchObject({ over_free: 1, free_limit: 2 });
      input.bandPlans = [{ band_id: 'real1', plan: 'pro', source: 'apple', status: 'active' }];
      expect(computeOwnerStats(input, NOW).client_events).toMatchObject({ over_free: 0 });
    });

    it('unknown when the counts could not be read', () => {
      const input = base();
      input.errors = ['client_events'];
      expect(computeOwnerStats(input, NOW).client_events).toEqual({ events: null, bands: null, over_free: null, free_limit: 1 });
    });
  });

  it('gig pages: made, public, new in 7 days, views in the last 24 hours (test bands left out)', () => {
    const input = empty();
    input.bands = bands();
    input.publicGigs = [
      { code: 'aaa', band_id: 'real1', is_public: true, created_at: '2026-11-28T15:00:00Z' },
      { code: 'bbb', band_id: 'real2', is_public: false, created_at: '2026-11-01T15:00:00Z' },
      { code: 'ccc', band_id: 'gb', is_public: true, created_at: '2026-11-28T15:00:00Z' },
      { code: 'ddd', band_id: null, is_public: true, created_at: '2026-11-20T15:00:00Z' },
    ];
    input.gigHits = [
      { code: 'aaa', minute: '2026-11-29T19:00:00Z', hits: 5 },
      { code: 'aaa', minute: '2026-11-28T19:00:00Z', hits: 7 }, // older than 24 h
      { code: 'ddd', minute: '2026-11-29T12:00:00Z', hits: 2 },
      { code: 'ccc', minute: '2026-11-29T12:00:00Z', hits: 40 },
    ];
    expect(computeOwnerStats(input, NOW).public_gigs).toEqual({ pages: 3, public: 2, new_7d: 1, views_24h: 7 });
    input.errors = ['public_gigs'];
    expect(computeOwnerStats(input, NOW).public_gigs).toEqual({ pages: null, public: null, new_7d: null, views_24h: null });
  });

  describe('plans', () => {
    it('paying, trial and granted bands; Pro and Bandleader among the paying; test bands left out', () => {
      const input = empty();
      input.bands = [...bands(), ...['x1', 'x2', 'x3'].map((id) => ({ id, name: `Band ${id}`, created_at: '2026-10-01T15:00:00Z' }))];
      input.bandPlans = [
        { band_id: 'real1', plan: 'pro', source: 'apple', status: 'active' },
        { band_id: 'real2', plan: 'bandleader', source: 'paddle', status: 'past_due' },
        { band_id: 'real3', plan: 'pro', source: 'trial', status: 'trialing' },
        { band_id: 'gb', plan: 'pro', source: 'apple', status: 'active' },
        { band_id: 'x1', plan: 'pro', source: 'grant', status: 'active' },
        { band_id: 'x2', plan: 'pro', source: 'google', status: 'canceled' },
        { band_id: 'x3', plan: 'free', source: 'grant', status: 'active' },
      ];
      expect(computeOwnerStats(input, NOW).plans).toMatchObject({ paying: 2, past_due: 1, trialing: 1, granted: 1, pro: 1, bandleader: 1 });
    });

    it('MRR from the live store subscriptions: monthly as is, yearly over 12, founding prices, sandbox and test bands out', () => {
      const input = empty();
      input.bands = bands();
      input.billing = [
        { band_id: 'real1', plan: 'pro', status: 'active', provider: 'apple', sku: 'bw_pro_monthly', founding: false, sandbox: false },
        { band_id: 'real2', plan: 'bandleader', status: 'active', provider: 'paddle', sku: 'bw_bandleader_annual', founding: false, sandbox: false },
        { band_id: 'real3', plan: 'pro', status: 'active', provider: 'google', sku: 'bw_pro_monthly', founding: true, sandbox: false },
        { band_id: 'real3', plan: 'pro', status: 'active', provider: 'apple', sku: 'bw_pro_monthly', founding: false, sandbox: true },
        { band_id: 'gb', plan: 'pro', status: 'active', provider: 'apple', sku: 'bw_pro_monthly', founding: false, sandbox: false },
        { band_id: 'real1', plan: 'pro', status: 'canceled', provider: 'apple', sku: 'bw_pro_monthly', founding: false, sandbox: false },
      ];
      // 14.99 + 249 / 12 (20.75) + 8.99
      expect(computeOwnerStats(input, NOW).plans.mrr_usd).toBe(44.73);
    });

    it('nothing paying yet: zeros; unreadable: unknown', () => {
      expect(computeOwnerStats(empty(), NOW).plans).toEqual({ paying: 0, past_due: 0, trialing: 0, granted: 0, pro: 0, bandleader: 0, mrr_usd: 0 });
      const input = empty();
      input.errors = ['plans', 'billing'];
      expect(computeOwnerStats(input, NOW).plans).toEqual({ paying: null, past_due: null, trialing: null, granted: null, pro: null, bandleader: null, mrr_usd: null });
    });
  });

  it('the new parts carry no names, emails or ids', () => {
    const input = empty();
    input.bands = bands();
    input.accounts = [account('person-id-1', '2026-11-01T15:00:00Z', { signup_platform: 'ios' })];
    input.publicGigs = [{ code: 'secret-code', band_id: 'real1', is_public: true, created_at: '2026-11-28T15:00:00Z' }];
    const out = JSON.stringify(computeOwnerStats(input, NOW));
    expect(out).not.toMatch(/person-id-1|secret-code|real1|gmail/);
  });
});

describe('paying and free people, and every band with its size (12-08)', () => {
  const base = () => {
    const input = empty();
    input.bands = [
      { id: 'real1', name: 'The Hudson Line', created_at: '2026-10-01T15:00:00Z' },
      { id: 'real2', name: 'Brooklyn Brass', created_at: '2026-10-02T15:00:00Z' },
      { id: 'real3', name: 'Solo Act', created_at: '2026-10-03T15:00:00Z' },
      { id: 'real4', name: 'Empty Room', created_at: '2026-10-04T15:00:00Z' },
      { id: 'gb', name: 'GB Admin Band', created_at: '2026-01-01T15:00:00Z' },
    ];
    input.accounts = ['pays-pro', 'pays-both', 'member', 'solo', 'tester', 'nobody'].map((id) => account(id, '2026-10-01T15:00:00Z'));
    input.memberships = [
      { band_id: 'real1', user_id: 'pays-pro' },
      { band_id: 'real1', user_id: 'member' },
      { band_id: 'real1', user_id: 'pays-both' },
      { band_id: 'real2', user_id: 'pays-both' },
      { band_id: 'real2', user_id: 'member' },
      { band_id: 'real3', user_id: 'solo' },
      { band_id: 'gb', user_id: 'tester' },
    ];
    const sub = (band_id: string, payer_user_id: string, plan: string, extra: object = {}) => ({
      band_id, payer_user_id, plan, status: 'active', provider: 'apple', sku: `bw_${plan}_monthly`, founding: false, sandbox: false, ...extra,
    });
    input.billing = [
      sub('real1', 'pays-pro', 'pro'),
      sub('real2', 'pays-both', 'bandleader'),
      sub('real1', 'pays-both', 'pro', { status: 'past_due' }),
      sub('real3', 'solo', 'pro', { sandbox: true }),
      sub('real3', 'solo', 'pro', { status: 'canceled' }),
      sub('gb', 'tester', 'pro'),
    ];
    input.bandPlans = [
      { band_id: 'real1', plan: 'pro', source: 'apple', status: 'active' },
      { band_id: 'real2', plan: 'bandleader', source: 'apple', status: 'active' },
    ];
    return input;
  };

  it('paying people (a live store subscription of their own) by their top plan; everyone else is free', () => {
    const s = computeOwnerStats(base(), NOW);
    // Real accounts: pays-pro, pays-both, member, solo, nobody (tester is test only).
    expect(s.users).toEqual({ paying: 2, free: 3, pro: 1, bandleader: 1, in_paid_band: 3 });
  });

  it('unknown when the accounts or subscriptions could not be read', () => {
    const input = base();
    input.errors = ['billing'];
    expect(computeOwnerStats(input, NOW).users).toMatchObject({ paying: null, free: null, pro: null, bandleader: null });
  });

  it('every real band with how many people it has, biggest first, then by name', () => {
    const s = computeOwnerStats(base(), NOW);
    expect(s.band_sizes?.map(({ name, members }) => ({ name, members }))).toEqual([
      { name: 'The Hudson Line', members: 3 },
      { name: 'Brooklyn Brass', members: 2 },
      { name: 'Solo Act', members: 1 },
      { name: 'Empty Room', members: 0 },
    ]);
  });

  it('band sizes unknown when bands or members could not be read', () => {
    const input = base();
    input.errors = ['members'];
    expect(computeOwnerStats(input, NOW).band_sizes).toBeNull();
  });
});

describe('which bands are alive (12-08, widget A)', () => {
  // NOW = Sun 29 Nov 2026. 7-day window from Mon 23 Nov; 14-day from Mon 16 Nov (New York).
  const base = () => {
    const input = empty();
    input.bands = [
      { id: 'busy', name: 'Busy Duo', created_at: '2026-09-01T15:00:00Z' },
      { id: 'quiet', name: 'Quiet Trio', created_at: '2026-09-01T15:00:00Z' },
      { id: 'calm', name: 'Calm Pair', created_at: '2026-09-01T15:00:00Z' },
      { id: 'fresh', name: 'Fresh Solo', created_at: '2026-11-27T15:00:00Z' },
      { id: 'gb', name: 'GB Admin Band', created_at: '2026-01-01T15:00:00Z' },
    ];
    input.accounts = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => account(id, '2026-09-01T15:00:00Z'));
    input.memberships = [
      { band_id: 'busy', user_id: 'a' }, { band_id: 'busy', user_id: 'b' },
      { band_id: 'quiet', user_id: 'c' }, { band_id: 'quiet', user_id: 'd' }, { band_id: 'quiet', user_id: 'e' },
      { band_id: 'calm', user_id: 'f' }, { band_id: 'calm', user_id: 'a' },
      { band_id: 'fresh', user_id: 'g' },
    ];
    input.activity = [
      { band_id: 'busy', at: '2026-11-28T15:00:00Z' },
      { band_id: 'calm', at: '2026-11-18T15:00:00Z' }, // 11 days ago: not this week, not quiet
    ];
    return input;
  };

  it('bands with two or more people that were active in the last 7 days', () => {
    expect(computeOwnerStats(base(), NOW).multi_member_bands).toEqual({ count: 3, of: 4, active_7d: 1 });
  });

  it('each band says if it is active (7 days), quiet (14 days, older than 14 days), new or calm', () => {
    expect(computeOwnerStats(base(), NOW).band_sizes).toEqual([
      { name: 'Quiet Trio', members: 3, state: 'quiet' },
      { name: 'Busy Duo', members: 2, state: 'active' },
      { name: 'Calm Pair', members: 2, state: 'calm' },
      { name: 'Fresh Solo', members: 1, state: 'new' },
    ]);
  });

  it('a Live rehearsal makes a band active too', () => {
    const input = base();
    input.rehearsalSessions = [{ band_id: 'quiet', started_at: '2026-11-27T15:00:00Z' }];
    const s = computeOwnerStats(input, NOW);
    expect(s.band_sizes?.find((b) => b.name === 'Quiet Trio')?.state).toBe('active');
    expect(s.multi_member_bands.active_7d).toBe(2);
  });

  it('what happens in a place that is not a band (My songs, 325) is nobody’s band being active', () => {
    const input = base();
    const before = computeOwnerStats(input, NOW);
    // Setlists of My songs are read with the bands' own; its id is not among the bands.
    input.activity.push({ band_id: 'my-songs-of-a', at: '2026-11-28T15:00:00Z' });
    input.eventBandIds = ['busy', 'my-songs-of-a'];
    const s = computeOwnerStats(input, NOW);
    expect(s.active_bands_7d).toBe(1);
    expect(s.active_bands_7d).toBe(before.active_bands_7d);
    expect(s.totals.bands_active_7d).toBe(1);
    expect(s.founding.candidates).toBe(1);
  });

  it('bands not read: whatever counts them is unknown, never a zero, and the source is named', () => {
    const input = base();
    input.bands = [];
    input.errors = ['bands'];
    input.bandPlans = [{ band_id: 'busy', plan: 'pro', source: 'paddle', status: 'active' }];
    input.billing = [{ band_id: 'busy', payer_user_id: 'a', plan: 'pro', status: 'active', provider: 'paddle', sku: 'pro_month', founding: false, sandbox: false }];
    const s = computeOwnerStats(input, NOW);
    expect(s.errors).toEqual(['bands']);
    expect(s.active_bands_7d).toBeNull();
    expect(s.bands).toMatchObject({ today: null, yesterday: null, yesterday_by_now: null, d7: null, d30: null, series14: [] });
    expect(s.activation_48h.activated).toBeNull();
    expect(s.live_week).toMatchObject({ total: null, rehearsals: null, gigs: null });
    expect(s.invites_pending).toBeNull();
    expect(s.founding).toEqual({ candidates: null, granted: null });
    expect(s.client_events).toMatchObject({ events: null, bands: null, over_free: null });
    expect(s.public_gigs).toEqual({ pages: null, public: null, new_7d: null, views_24h: null });
    expect(s.plans).toEqual({ paying: null, past_due: null, trialing: null, granted: null, pro: null, bandleader: null, mrr_usd: null });
    expect(s.users.paying).toBeNull();
    expect(s.excluded.bands).toBeNull();
    expect(s.signups.d30).toBe(0); // people are counted on their own
  });

  it('when an activity source could not be read, no state and no active count (never a wrong "quiet")', () => {
    const input = base();
    input.errors = ['chat'];
    const s = computeOwnerStats(input, NOW);
    expect(s.multi_member_bands.active_7d).toBeNull();
    expect(s.band_sizes?.every((b) => b.state === null)).toBe(true);
  });
});
