/**
 * Walk 11, L3: the phone's clock is not the band's. Past midnight in Madrid, tonight's gig of a New York band
 * became "Yesterday", COMPLETED and unpaid while the band was on stage. A gig is over only when it is over on the
 * phone's clock AND on the band's; with no zone known, on the phone's alone.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gigNow, hasPlayed, isGigOver, playedAt, runsLate, setBandZones } from '../gigTiming';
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
  it('its chat’s tile and a date to keep free, the same', () => {
    expect(chatEventLook({ ...row, event_type: 'gig' }, now)).toEqual({ kind: 'gig', date: '2026-11-21', past: false });
    const hold = { date: '2026-11-21', startTime: '20:30', endTime: '23:30', bandId: 'ny' };
    expect([isHoldOver(hold, now), isHoldOver(hold, at(22, 7))]).toEqual([false, true]);
  });
});
