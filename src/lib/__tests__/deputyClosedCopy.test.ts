// Claude r7 (5): a request whose deputy was removed from the band (182: the
// page is closed, without fee or keys) showed "This gig is over." for a gig
// still to come.
import { describe, it, expect } from 'vitest';
import { DEPUTY_STRINGS, closedCopy } from '../../deputy/strings';

const S = DEPUTY_STRINGS.en;
const base = { closed: true, event_cancelled: false, status: 'available', fee: 250, calendar_token: 'a'.repeat(64), gig_calendar_token: 'b'.repeat(64), event_title: 'Spring Social', event_date: '2001-06-01' };

describe('the closed reply page says why', () => {
  it("removed from the band (182 says removed: true): You're no longer on this gig.", () => {
    expect(closedCopy({ ...base, fee: null, calendar_token: null, gig_calendar_token: null, removed: true }, S)).toEqual([S.removedTitle, S.removedBody]);
    expect(S.removedTitle).toBe("You're no longer on this gig.");
  });

  // Claude #285 r9 MINOR: a gig back to a private quote sends fee and both
  // keys null too (and no title or date). Without the flag that is not
  // "removed": the neutral closed wording, whatever the status says.
  it('a gig back to a private quote (hidden: no title, no date, keys null): closed, never removed', () => {
    const hidden = { ...base, fee: null, calendar_token: null, gig_calendar_token: null, event_title: null, event_date: null };
    expect(closedCopy(hidden, S)).toEqual([S.closedTitle, S.closedBody]);
    expect(closedCopy({ ...hidden, status: 'cancelled' }, S)).toEqual([S.closedTitle, S.closedBody]);
    expect(closedCopy(hidden, S)[0]).not.toBe(S.removedTitle);
  });

  it('cancelled by the band, withdrawn, or over: as before', () => {
    expect(closedCopy({ ...base, event_cancelled: true, fee: null, calendar_token: null, gig_calendar_token: null }, S)).toEqual([S.cancelledTitle, S.cancelledBody]);
    expect(closedCopy({ ...base, status: 'cancelled' }, S)).toEqual([S.closedTitle, S.closedBody]);
    expect(closedCopy(base, S)).toEqual([S.pastTitle, S.pastBody]);
    // A past gig offered without a fee still has its keys: over, not removed.
    expect(closedCopy({ ...base, fee: null }, S)).toEqual([S.pastTitle, S.pastBody]);
  });

  // Codex #285 @ 6ab65eb9 M3: a server before 182 sends no calendar keys at
  // all. Their absence is not "removed": the neutral wording (closed, or
  // over once the date has passed), never "You're no longer on this gig."
  it('a server before 182 (no calendar keys in the view): neutral wording, never removed', () => {
    const { calendar_token: _c, gig_calendar_token: _g, ...pre182 } = base;
    const upcoming = { ...pre182, fee: null, event_date: '2999-06-01' };
    expect(closedCopy(upcoming, S)).toEqual([S.closedTitle, S.closedBody]);
    expect(closedCopy({ ...upcoming, event_date: null }, S)).toEqual([S.closedTitle, S.closedBody]);
    expect(closedCopy({ ...upcoming, event_date: '2001-06-01' }, S)).toEqual([S.pastTitle, S.pastBody]);
    for (const v of [upcoming, { ...upcoming, event_date: null }, { ...upcoming, event_date: '2001-06-01' }]) {
      expect(closedCopy(v, S)[0]).not.toBe(S.removedTitle);
    }
  });

  it('every language has the new copy', () => {
    for (const [lang, s] of Object.entries(DEPUTY_STRINGS)) {
      expect(s.removedTitle, lang).toBeTruthy();
      expect(s.removedBody, lang).toContain('{band}');
      if (lang !== 'en') expect(s.removedTitle, lang).not.toBe(S.removedTitle);
    }
  });
});

// Audit 12-15 D-13 + D-18 (migration 253): the first yes is booked, the others
// read "Already covered"; US English says "sub", never "deputy".
describe('the first yes is booked (253)', () => {
  it('a covered request says "Already covered, thanks."', () => {
    expect(closedCopy({ ...base, status: 'cancelled', covered: true }, S)).toEqual([S.coveredTitle, S.coveredBody]);
    expect(S.coveredTitle).toBe('Already covered, thanks.');
  });
  it('withdrawn by the band (not covered) still says the request is closed', () => {
    expect(closedCopy({ ...base, status: 'cancelled', covered: false }, S)).toEqual([S.closedTitle, S.closedBody]);
  });
  it('the booked sub reads "You\'re booked."; the question says the first yes gets the gig', () => {
    expect(S.yesTitle).toBe("You're booked.");
    expect(S.firstYes).toBe('The first sub to say yes gets the gig.');
  });
  it('every language has the new lines', () => {
    for (const d of Object.values(DEPUTY_STRINGS)) {
      for (const k of ['coveredTitle', 'coveredBody', 'firstYes', 'setlistTitle', 'setNumber'] as const) expect(d[k], k).toBeTruthy();
    }
  });
  it('US English says "sub", never "deputy"', () => {
    for (const v of Object.values(DEPUTY_STRINGS.en)) expect(v.toLowerCase()).not.toMatch(/deput/);
  });
});
