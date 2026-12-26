import { describe, expect, it } from 'vitest';
import { bandMoneyStats, dashboardRevenueFallback, memberPayStats, type MoneyEvent } from '@/lib/homeMoney';

// UX audit 12-15: A-1 (admin REVENUE mixed the admin's personal gigs into the
// band's money) and A-7 / D-2 (member "TOTAL EARNED" was all-time, every band,
// personal gigs included, so it never matched My money).
const BAND = 'band-velvet';
const OTHER = 'band-brooklyn';
const ME = 'user-marta';
const TODAY = '2026-12-15';

const events: MoneyEvent[] = [
  { id: 'wedding', band_id: BAND, status: 'confirmed', event_type: 'gig', event_date: '2026-12-06', fee: 2400 },
  { id: 'nye', band_id: BAND, status: 'confirmed', event_type: 'gig', event_date: '2026-12-31', fee: 3000 },
  { id: 'last-year', band_id: BAND, status: 'completed', event_type: 'gig', event_date: '2025-11-01', fee: 1000 },
  { id: 'rehearsal', band_id: BAND, status: 'confirmed', event_type: 'rehearsal', event_date: '2026-12-20', fee: 0 },
  { id: 'hold', band_id: BAND, status: 'tentative', event_type: 'gig', event_date: '2026-12-27', fee: 1800 },
  { id: 'hoboken-solo', band_id: null, created_by: ME, status: 'confirmed', event_type: 'gig', event_date: '2026-12-10', fee: 400 },
  { id: 'solo-ahead', band_id: null, created_by: ME, status: 'confirmed', event_type: 'gig', event_date: '2026-12-22', fee: 250 },
  { id: 'other-band', band_id: OTHER, status: 'confirmed', event_type: 'gig', event_date: '2026-12-12', fee: 900 },
];

describe('bandMoneyStats (admin tiles)', () => {
  it('keeps the admin’s personal gigs out of REVENUE and CONFIRMED GIGS (A-1)', () => {
    const s = bandMoneyStats(events, { bandId: BAND, userId: ME, today: TODAY });
    expect(s.revenue).toBe(5400); // wedding + NYE, this year, this band
    expect(s.confirmedGigs).toBe(1); // NYE only: the solo gig ahead is not the band's
    expect(s.personalRevenue).toBe(650);
    expect(s.personalGigs).toBe(2);
  });

  it('a gig that repeats is one to come while it goes on; its money stays the year’s own', () => {
    const weekly = { id: 'fridays', band_id: BAND, status: 'confirmed', event_type: 'gig', event_date: '2026-10-02', fee: 300, is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } } as MoneyEvent;
    expect(bandMoneyStats([weekly], { bandId: BAND, userId: ME, today: TODAY })).toMatchObject({ confirmedGigs: 1, revenue: 300 });
    expect(memberPayStats([weekly], { fridays: [{ userId: ME, status: 'confirmed', fee: 80 }] as never }, { bandId: BAND, userId: ME, today: TODAY })).toMatchObject({ comingUpCount: 1, comingUp: 0, played: 80 });
    expect(bandMoneyStats([{ ...weekly, recurrence_rule: { frequency: 'weekly', until: '2026-12-01' } } as MoneyEvent], { bandId: BAND, userId: ME, today: TODAY }).confirmedGigs).toBe(0);
  });

  it('never counts another band, a hold, a rehearsal or last year', () => {
    const s = bandMoneyStats(events, { bandId: BAND, userId: ME, today: TODAY });
    expect(s.revenue).not.toBeGreaterThan(5400);
  });

  it('ignores somebody else’s personal gig', () => {
    const s = bandMoneyStats([{ band_id: null, created_by: 'someone-else', status: 'confirmed', event_date: '2026-03-01', fee: 999 }], {
      bandId: BAND,
      userId: ME,
      today: TODAY,
    });
    expect(s.personalRevenue).toBe(0);
  });
});

describe('memberPayStats (member tiles)', () => {
  const lineups = {
    wedding: [{ userId: ME, status: 'confirmed', fee: 200 }],
    nye: [{ userId: ME, status: 'confirmed', fee: 300 }],
    'last-year': [{ userId: ME, status: 'confirmed', fee: 150 }],
    hold: [{ userId: ME, status: 'pending', fee: 180 }],
    'other-band': [{ userId: ME, status: 'confirmed', fee: 90 }],
    'hoboken-solo': [{ userId: ME, status: 'confirmed', fee: 400 }],
  };

  it('PLAYED is this band, this year, the member’s own fee (D-2)', () => {
    const s = memberPayStats(events, lineups, { bandId: BAND, userId: ME, today: TODAY });
    expect(s.played).toBe(200); // not last year, not the other band, not the solo gig
    expect(s.year).toBe(2026);
  });

  it('PAY COMING UP is the member’s own fee ahead, never the gig fee', () => {
    const s = memberPayStats(events, lineups, { bandId: BAND, userId: ME, today: TODAY });
    expect(s.comingUp).toBe(300);
    expect(s.comingUpCount).toBe(1);
  });

  it('a gig the member was never on adds nothing', () => {
    const s = memberPayStats(events, {}, { bandId: BAND, userId: ME, today: TODAY });
    expect(s.played + s.comingUp).toBe(0);
  });

  it('a solo account counts its own personal gigs', () => {
    const s = memberPayStats(events, {}, { bandId: null, userId: ME, today: TODAY });
    expect(s.played).toBe(400);
    expect(s.comingUp).toBe(250);
  });
});

// Codex delta 12-17 (M1): a USD band with a gig in euros. $1,000 + €1,000 is
// never "$2,000": the euros stay apart, per currency.
describe('a band gig in another currency', () => {
  const mixed: MoneyEvent[] = [
    { id: 'hoboken', band_id: BAND, status: 'confirmed', event_type: 'gig', event_date: '2026-10-03', fee: 1000, currency: 'USD' },
    { id: 'lisbon', band_id: BAND, status: 'completed', event_type: 'gig', event_date: '2026-11-07', fee: 1000, currency: 'EUR' },
    { id: 'london', band_id: BAND, status: 'confirmed', event_type: 'gig', event_date: '2026-12-31', fee: 500, currency: 'gbp' },
    { id: 'no-currency', band_id: BAND, status: 'confirmed', event_type: 'gig', event_date: '2026-09-01', fee: 200 },
    // A personal gig: its currency column can be the old EUR default, so it counts as before.
    { id: 'solo', band_id: null, created_by: ME, status: 'confirmed', event_type: 'gig', event_date: '2026-08-01', fee: 300, currency: 'EUR' },
  ];

  it('REVENUE adds only the band’s currency; the others are kept per currency', () => {
    const s = bandMoneyStats(mixed, { bandId: BAND, userId: ME, today: TODAY, currency: 'USD' });
    expect(s.revenue).toBe(1200);
    expect(s.otherRevenue).toEqual({ EUR: 1000, GBP: 500 });
    expect(s.confirmedGigs).toBe(1);
    expect(s.personalRevenue).toBe(300);
  });

  it('the member’s own pay: the same split', () => {
    const lineups = {
      hoboken: [{ userId: ME, status: 'confirmed', fee: 250 }],
      lisbon: [{ userId: ME, status: 'confirmed', fee: 200 }],
      london: [{ userId: ME, status: 'confirmed', fee: 150 }],
    };
    const s = memberPayStats(mixed, lineups, { bandId: BAND, userId: ME, today: TODAY, currency: 'USD' });
    expect(s.played).toBe(250);
    expect(s.comingUp).toBe(0);
    expect(s.otherPay).toEqual({ EUR: 200, GBP: 150 });
    // Codex rev 2 #9: the London gig ahead is still one of the member's confirmed gigs.
    expect(s.comingUpCount).toBe(1);
    // Review M3: what they earned on gigs already played, in other currencies (Lisbon), apart from
    // the one still ahead (London): Analytics' "Total earned" beside `played`.
    expect(s.otherPlayed).toEqual({ EUR: 200 });
  });

  it('with no band currency known, everything counts as before', () => {
    const s = bandMoneyStats(mixed, { bandId: BAND, userId: ME, today: TODAY });
    expect(s.revenue).toBe(2700);
    expect(s.otherRevenue).toEqual({});
  });
});

describe("Home's fallback to the dashboard's sums (Codex r3 #6)", () => {
  it('a cache from before (no currency: $1,000 + €1,000 read as $2,000) shows nothing', () => {
    expect(dashboardRevenueFallback({ totalRevenue: 2000 }, 'USD')).toEqual({ totalRevenue: 0, otherRevenue: {} });
  });
  it('sums made in another currency (the band changed it) are not relabeled', () => {
    expect(dashboardRevenueFallback({ totalRevenue: 1000, otherRevenue: { USD: 500 }, currency: 'EUR' }, 'USD')).toEqual({ totalRevenue: 0, otherRevenue: {} });
  });
  it('sums made without knowing the currency show nothing', () => {
    expect(dashboardRevenueFallback({ totalRevenue: 1500, currency: null }, 'USD').totalRevenue).toBe(0);
  });
  it("sums in the band's currency of now are shown, the others apart", () => {
    expect(dashboardRevenueFallback({ totalRevenue: 1500, otherRevenue: { EUR: 1000 }, currency: 'usd' }, 'USD')).toEqual({ totalRevenue: 1500, otherRevenue: { EUR: 1000 } });
  });
});
