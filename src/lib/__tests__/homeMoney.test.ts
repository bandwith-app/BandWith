import { describe, expect, it } from 'vitest';
import { bandMoneyStats, memberPayStats, type MoneyEvent } from '@/lib/homeMoney';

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
