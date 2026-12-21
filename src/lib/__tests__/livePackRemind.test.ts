/**
 * 12-20 #247: "Remind" (Offline: 4 of 5 ready) always failed with "Try again"
 * more than 7 days before the gig, and on a second tap within 6 hours: the
 * server's bw_live_pack_remind (170 + 198) says no then, without a reason.
 * The app works the answer out by the same rule: the gig's day between the
 * server's today (UTC, current_date) and 7 days from it, and one reminder per
 * member and gig every 6 hours (kept on this device: the client can't read
 * the member's notifications).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { remindOpensOn, remindState, recordRemind, lastRemindAt } from '../livePackRemind';

beforeEach(() => localStorage.clear());

const at = (iso: string) => new Date(iso);

describe('when Remind can work (#247)', () => {
  it('opens 7 days before the gig', () => {
    expect(remindOpensOn('2027-01-15')).toBe('2027-01-08');
    expect(remindOpensOn('2027-03-03')).toBe('2027-02-24');
  });

  it('more than 7 days before: not yet, and from which day', () => {
    expect(remindState({ eventDate: '2027-01-15', now: at('2026-12-21T15:00:00Z') })).toEqual({ kind: 'early', from: '2027-01-08' });
    // The server's day is UTC: 11:59 PM UTC on Jan 7 is still too early.
    expect(remindState({ eventDate: '2027-01-15', now: at('2027-01-07T23:59:00Z') })).toEqual({ kind: 'early', from: '2027-01-08' });
  });

  it('from 7 days before to the gig day: open', () => {
    expect(remindState({ eventDate: '2027-01-15', now: at('2027-01-08T00:01:00Z') })).toEqual({ kind: 'open' });
    expect(remindState({ eventDate: '2027-01-15', now: at('2027-01-15T22:00:00Z') })).toEqual({ kind: 'open' });
  });

  it('after the gig day: closed (no button that can only fail)', () => {
    expect(remindState({ eventDate: '2027-01-15', now: at('2027-01-16T00:30:00Z') })).toEqual({ kind: 'closed' });
  });

  it('no date known: open (the server decides)', () => {
    expect(remindState({ eventDate: undefined, now: at('2027-01-10T12:00:00Z') })).toEqual({ kind: 'open' });
  });

  it('reminded within 6 hours: done, with the time', () => {
    const last = '2027-01-10T15:10:00.000Z';
    expect(remindState({ eventDate: '2027-01-15', now: at('2027-01-10T18:00:00Z'), last })).toEqual({ kind: 'reminded', at: last });
    expect(remindState({ eventDate: '2027-01-15', now: at('2027-01-10T21:11:00Z'), last })).toEqual({ kind: 'open' });
  });

  it('a reminder is kept on this device per gig and member', () => {
    expect(lastRemindAt('ev-1', 'u-2')).toBeNull();
    recordRemind('ev-1', 'u-2', at('2027-01-10T15:10:00Z'));
    expect(lastRemindAt('ev-1', 'u-2')).toBe('2027-01-10T15:10:00.000Z');
    expect(lastRemindAt('ev-1', 'u-3')).toBeNull();
    expect(lastRemindAt('ev-2', 'u-2')).toBeNull();
  });
});
