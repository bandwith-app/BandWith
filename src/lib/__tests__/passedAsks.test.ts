/** Walk 11, L1: what still asks after midnight, and after the night: the inbox and Home's Your turn, by the night's own hours. */
import { describe, expect, it } from 'vitest';
import { asks, rowState } from '../inboxAsk';
import { yourTurn } from '../yourTurn';
import type { DateHold } from '../dateHolds';
import app from '@/app/AuthenticatedApp.tsx?raw';

const at = (h: number, m = 0) => new Date(2026, 10, 22, h, m);
const today = '2026-11-22';
const invite = { id: 'n', type: 'event_invite', read: false, created_at: '2026-11-10T10:00:00Z', data: { event_id: 'e', event_date: '2026-11-21', event_time: '22:00' } };
const show = { date: '2026-11-21', time: '22:00', endTime: '01:30', timeSet: true, status: 'CONFIRMED' };
const hold = { eventId: 'e', bandId: 'b', bandName: 'Night Owls', date: '2026-11-21', startTime: '22:00', endTime: '01:30', venueName: null, venueCity: null, myAnswer: null, answeredAt: null } as DateHold;

describe('the inbox', () => {
  it('an invitation: asked while the show is on past midnight, over once it ends', () => {
    expect(rowState(invite, { event: show, today, now: at(0, 30) })).toMatchObject({ kind: 'ask' });
    expect(rowState(invite, { event: show, today, now: at(1, 30) })).toEqual({ kind: 'over', why: 'past' });
  });
  it('the notice alone, with the event not on this phone: its own day', () => {
    expect(rowState(invite, { today, now: at(9) })).toEqual({ kind: 'over', why: 'past' });
  });
  it('a date to keep free, which the server still gives for hours after', () => {
    const n = { ...invite, type: 'date_hold' };
    expect(asks(rowState(n, { hold, today, now: at(0, 30) }))).toBe(true);
    expect(rowState(n, { hold, today, now: at(3) })).toEqual({ kind: 'over', why: 'past' });
  });
});

describe('Home, Your turn', () => {
  const base = (now: Date) => ({ today, now, userId: 'me', isAdmin: false, events: [], quotes: [], lineups: {}, holds: [hold] }) as unknown as Parameters<typeof yourTurn>[0];
  it('a possible gig is asked until its night is over', () => {
    expect(yourTurn(base(at(0, 30))).map((i) => i.kind)).toEqual(['hold']);
    expect(yourTurn(base(at(3)))).toEqual([]);
  });
  it('and an invitation of the night still on', () => {
    const last = { id: 'e', band_id: 'b', title: 'Harbor Gala', event_type: 'gig', status: 'confirmed', event_date: '2026-11-21', start_time: '22:00', end_time: '01:30' };
    const items = (now: Date) => yourTurn({ ...base(now), holds: [], events: [last], lineups: { e: [{ name: 'Me', userId: 'me', status: 'pending' }] } } as unknown as Parameters<typeof yourTurn>[0]).map((i) => i.kind);
    expect(items(at(0, 30))).toEqual(['rsvp']);
    expect(items(at(3))).toEqual([]);
  });
});

describe('the pop-up of a poll that arrives while the app is open', () => {
  it('is checked like the one at the start: nothing left to vote, no pop-up', () => {
    const live = app.slice(app.indexOf('onNewRehearsalPoll: (notif) => {'), app.indexOf('const [clearedNoticeIds'));
    expect(live).toMatch(/pollPrompt\(notif\.type, pollId, user\.id\)/);
    expect(live).toMatch(/'settled'\) markRowsReadRef\.current\(\[notif\.id\]\)/);
    // And an invitation goes with its own notice, for the day when there is no signal.
    expect(app.match(/invitePrompt\(eventId, user\.id, (notif|unreadInvite)\)/g)).toHaveLength(2);
  });
});
