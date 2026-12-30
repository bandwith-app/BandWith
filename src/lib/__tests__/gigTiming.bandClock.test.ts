/**
 * Walk 11, L3: the phone's clock is not the band's. Past midnight in Madrid, tonight's gig of a New York band
 * became "Yesterday", COMPLETED and unpaid while the band was on stage. A gig is over only when it is over on the
 * phone's clock AND on the band's; with no zone known, on the phone's alone.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gigNow, hasPlayed, isGigOver, isSurelyOver, overAt, playedAt, runsLate, setBandZones } from '../gigTiming';
import { lastNights, nextNight, toCome } from '../nextNight';
import { chatEventLook } from '../chatEventLook';
import { isHoldOver } from '../dateHolds';
import { pastPage } from '../pastSeries';
import { payoutsDue } from '../payoutsDue';
import { endsAfterMidnightNow, isOver, isToday, stillOn } from '../upcomingList';
import { mayStillPlay, nextTurnChange } from '../yourTurn';

declare const process: { env: Record<string, string | undefined> };
const zone = process.env.TZ;
beforeEach(() => {
  process.env.TZ = 'Europe/Madrid';
  setBandZones([{ id: 'ny', time_zone: 'America/New_York' }, { id: 'tokyo', time_zone: 'Asia/Tokyo' }, { id: 'odd', time_zone: 'Nowhere/Land' }, { id: 'none', time_zone: null }]);
});
afterEach(() => setBandZones([]));
afterAll(() => {
  process.env.TZ = zone;
});

/** On the phone, in Madrid: six hours ahead of New York. */
const at = (d: number, h: number, min = 0) => new Date(2026, 10, d, h, min);
const gig = { date: '2026-11-21', start: '20:30', end: '23:30', band: 'ny' };

describe('over on both clocks', () => {
  it('at 12:30 AM in Madrid it is 6:30 PM in New York: not over, still Today', () => {
    expect(isGigOver(gig, at(22, 0, 30))).toBe(false);
    expect(gigNow(gig, at(22, 0, 30)).getDate()).toBe(21);
    expect(isGigOver(gig, at(22, 5, 59))).toBe(false);
    expect(isGigOver(gig, at(22, 6, 0))).toBe(true);
    // Over: the day words are the phone's again.
    expect(gigNow(gig, at(22, 6, 0)).getDate()).toBe(22);
  });
  it('running late goes by the band’s clock too', () => {
    expect([runsLate(gig, at(22, 0, 30)), runsLate(gig, at(22, 6, 30)), runsLate(gig, at(22, 8, 30))]).toEqual([false, true, false]);
  });
  it('a band ahead of the phone: over there, still the phone’s day: not over', () => {
    const tokyo = { ...gig, band: 'tokyo' };
    expect(isGigOver(tokyo, at(21, 18, 0))).toBe(false);
    expect(isGigOver(tokyo, at(22, 0, 1))).toBe(true);
  });
  it('no zone known, or one this phone doesn’t know: the phone’s clock alone', () => {
    for (const band of ['none', 'odd', 'someone-elses', null, undefined]) {
      expect(isGigOver({ ...gig, band }, at(22, 0, 30))).toBe(true);
      expect(gigNow({ ...gig, band }, at(22, 0, 30)).getDate()).toBe(22);
    }
  });
  it('has it played: once its day is over there; the list looks again then', () => {
    expect([hasPlayed(gig, at(22, 0, 30)), hasPlayed(gig, at(22, 5, 59)), hasPlayed(gig, at(22, 6, 0))]).toEqual([false, false, true]);
    expect(playedAt(gig, at(22, 0, 30))).toEqual(at(22, 6, 0));
    expect(playedAt({ ...gig, band: null }, at(22, 0, 30))).toEqual(at(22, 0, 0));
  });
});

// Review of walk 11, 2: the phone's midnight comes before the show there, not only after its end.
describe('10 PM to 2 AM in New York, read in Madrid', () => {
  const late = { date: '2026-11-21', start: '22:00', end: '02:00', band: 'ny' };
  it('at the phone’s 00:30 the show is still ahead: today’s, on the band’s clock', () => {
    expect(gigNow(late, at(22, 0, 30))).toEqual(at(21, 18, 30));
    expect(gigNow(late, at(22, 1, 59))).toEqual(at(21, 19, 59));
    // While it plays, past midnight there too, until it is over.
    expect(gigNow(late, at(22, 7, 0))).toEqual(at(22, 1, 0));
    expect(gigNow(late, at(22, 8, 0))).toEqual(at(22, 8, 0));
  });
  it('before the phone’s midnight, and with a band ahead, the phone’s clock', () => {
    expect(gigNow(late, at(21, 23, 59))).toEqual(at(21, 23, 59));
    expect(gigNow({ ...late, band: 'tokyo' }, at(22, 0, 30))).toEqual(at(22, 0, 30));
  });
});

// Review of walk 11: before the bands are loaded, nothing is closed for good within a day of the date.
describe('over for sure', () => {
  it('the zone known: as isGigOver', () => {
    expect([isSurelyOver(gig, at(22, 0, 30)), isSurelyOver(gig, at(22, 6, 0))]).toEqual([false, true]);
    expect(isSurelyOver({ ...gig, band: 'none' }, at(22, 0, 30))).toBe(true);
  });
  it('not known: only once it is over in every zone', () => {
    for (const band of ['not-loaded', null, undefined]) {
      expect(isGigOver({ ...gig, band }, at(22, 0, 30))).toBe(true);
      expect(isSurelyOver({ ...gig, band }, at(22, 23, 0))).toBe(false);
      expect(isSurelyOver({ ...gig, band }, at(23, 6, 0))).toBe(true);
    }
  });
});

// Review of walk 11, 6: past midnight in Honolulu it is already two days later on Kiritimati.
describe('a phone a whole day ahead of the band', () => {
  const show = { id: 's', band_id: 'hnl', event_date: '2026-11-20', start_time: '22:00', end_time: '01:00' };
  it('the show still on is in the lists until it ends', () => {
    process.env.TZ = 'Pacific/Kiritimati';
    setBandZones([{ id: 'hnl', time_zone: 'Pacific/Honolulu' }]);
    expect(nextNight(show, at(22, 0, 30))).toBe('2026-11-20');
    expect(lastNights([show], at(22, 0, 30))).toEqual([show]);
    expect(toCome(at(22, 0, 30))).toContain('event_date.gte.2026-11-20');
    expect(nextNight(show, at(22, 1, 1))).toBeNull();
    // The lists keep it while it may run late.
    expect(lastNights([show], at(22, 4, 1))).toEqual([]);
    const weekly = { ...show, event_date: '2026-11-06', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } };
    expect([nextNight(weekly, at(22, 0, 30)), nextNight(weekly, at(22, 1, 1))]).toEqual(['2026-11-20', '2026-11-27']);
  });
});

describe('everything that asks it', () => {
  const row = { id: 'g', eventId: 'g', band_id: 'ny', event_date: '2026-11-21', start_time: '20:30', end_time: '23:30' };
  let now: Date;
  beforeEach(() => void (now = at(22, 0, 30)));
  it('the lists: still on, tonight’s, not past', () => {
    expect([stillOn(row, now), endsAfterMidnightNow(row, now), isToday(row, now), isOver(row, now)]).toEqual([true, true, true, false]);
    expect([isToday(row, at(22, 7)), isOver(row, at(22, 7))]).toEqual([false, true]);
  });
  it('Past events doesn’t have it yet', () => {
    const ev = { ...row, date: '2026-11-21', status: 'CONFIRMED' };
    expect(pastPage([ev], true, '2026-11-22', now).singles).toEqual([]);
    expect(pastPage([ev], true, '2026-11-22', at(22, 7)).singles).toHaveLength(1);
  });
  it('nobody is owed for it yet', () => {
    const due = (when: Date) => payoutsDue({
      gigs: [{ id: 'g', band_id: 'ny', title: 'Harbor Gala', event_type: 'gig', status: 'confirmed', event_date: '2026-11-21', start_time: '20:30', end_time: '23:30' }],
      members: [{ event_id: 'g', user_id: 'u1', status: 'confirmed' }],
      money: [{ event_id: 'g', user_id: 'u1', fee: 200, paid_at: null }],
      viewerId: 'u1', isAdmin: true, now: when,
    } as unknown as Parameters<typeof payoutsDue>[0]);
    expect([due(now).length, due(at(22, 7)).length]).toEqual([0, 1]);
  });
  it('the client isn’t asked for the balance while the band plays, and is right after', () => {
    const client = { eventId: 'g', gigDate: '2026-11-21', state: 'collect' } as unknown as Parameters<typeof mayStillPlay>[0];
    const shows = { events: [row] } as unknown as Parameters<typeof mayStillPlay>[1];
    expect(mayStillPlay(client, { ...shows, now })).toBe(true);
    expect(mayStillPlay(client, { ...shows, now: at(22, 6, 0) })).toBe(false);
    expect(nextTurnChange(now, { ...shows, owing: [client] })).toEqual(at(22, 6, 0));
  });
  it('the list looks again at the band’s midnight: an answer still to give, here, elsewhere or to a possible gig', () => {
    const none = { events: [] } as unknown as Parameters<typeof nextTurnChange>[1];
    const hold = { eventId: 'g', date: '2026-11-21', startTime: '20:30', endTime: '23:30', bandId: 'ny', myAnswer: null };
    expect(overAt(gig, now)).toEqual(at(22, 6, 0));
    for (const with_ of [{ events: [row] }, { holds: [hold] }, { possible: [row] }, { elsewhere: { events: [row], polls: [] } }]) {
      expect(nextTurnChange(now, { ...none, ...with_ } as typeof none)).toEqual(at(22, 6, 0));
    }
    expect(nextTurnChange(now, none)).toEqual(at(23, 0, 0));
  });
  it('its chat’s tile and a date to keep free, the same', () => {
    expect(chatEventLook({ ...row, event_type: 'gig' }, now)).toEqual({ kind: 'gig', date: '2026-11-21', past: false });
    const hold = { date: '2026-11-21', startTime: '20:30', endTime: '23:30', bandId: 'ny' };
    expect([isHoldOver(hold, now), isHoldOver(hold, at(22, 7))]).toEqual([false, true]);
  });
});
