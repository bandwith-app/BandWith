/**
 * Trial, Dec 29: a poll for Dec 28, 29 and 30 with no vote-by still offered the 28th, and with every date gone it
 * would have stayed in Your turn for ever. A date counts until its day is over; a passed one asks nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));

import { rowState } from '../inboxAsk';
import { isPollDatePassed, isPollOver, pollDatesLeft } from '../pollDates';
import { pollStillAsks } from '../pollAsks';
import { PollVoteSync, type PollLike, type VoteStep } from '../pollVoteSync';
import { nextTurnChange, yourTurn, type YourTurnInput } from '../yourTurn';
import type { RehearsalPoll } from '../services/rehearsalPolls';

const ME = 'me';
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 29, 23, 30));
});
afterEach(() => vi.useRealTimers());

const opt = (day: number, over: Record<string, unknown> = {}) => ({ id: `d${day}`, poll_id: 'p1', proposed_date: `2026-12-${day}`, start_time: '19:00', created_at: '', has_voted: false, votes: [] as { user_id: string }[], ...over });
const poll = (options: ReturnType<typeof opt>[], over: Record<string, unknown> = {}) =>
  ({ id: 'p1', title: 'Let’s start', status: 'polling', invited_user_ids: null, options, ...over }) as unknown as RehearsalPoll;
const by = (...users: string[]) => ({ votes: users.map((user_id) => ({ user_id })), vote_count: users.length });

describe('the rule', () => {
  it('today counts until its day ends, yesterday is gone', () => {
    expect([28, 29, 30].map((d) => isPollDatePassed(opt(d)))).toEqual([true, false, false]);
    expect(pollDatesLeft([opt(28), opt(29), opt(30)]).map((o) => o.id)).toEqual(['d29', 'd30']);
  });
  it('a poll is over once every date has passed; one with no dates yet is not', () => {
    expect(isPollOver(poll([opt(27), opt(28)]))).toBe(true);
    expect(isPollOver(poll([opt(28), opt(29)]))).toBe(false);
    expect(isPollOver(poll([]))).toBe(false);
  });
});

describe('Your turn', () => {
  const turn = (p: RehearsalPoll, over: Partial<YourTurnInput> = {}) =>
    yourTurn({ today: '2026-12-29', now: new Date(), userId: ME, isAdmin: true, events: [], polls: [p] as never, ...over }).map((i) => i.kind);
  it('a date left: still asks for the vote', () => expect(turn(poll([opt(28), opt(29)]))).toEqual(['vote']));
  it('every date gone: no vote asked, in this band or another, not even while its row was being tapped', () => {
    const over = poll([opt(27), opt(28)]);
    expect(turn(over)).toEqual([]);
    expect(turn(over, { voting: new Set(['p1']) })).toEqual([]);
    expect(turn(over, { polls: [], elsewhere: { events: [], possible: [], polls: [{ ...over, bandName: 'Night Owls' }] } as never })).toEqual([]);
  });
  it('lock in waits for a vote on a date that can still be locked in', () => {
    expect(turn(poll([opt(28, { has_voted: true, ...by(ME, 'u2') }), opt(30)]))).toEqual([]);
    expect(turn(poll([opt(28, by('u2')), opt(30, { has_voted: true, ...by(ME) })]))).toEqual(['lock']);
    expect(turn(poll([opt(27), opt(28, { has_voted: true, ...by(ME) })]))).toEqual([]);
  });
});

describe('Your turn once the vote is closed (vote_by gone, dates still to come)', () => {
  const CLOSED = { vote_deadline: '2026-12-29T18:00:00Z' };
  const turn = (p: RehearsalPoll, over: Partial<YourTurnInput> = {}) =>
    yourTurn({ today: '2026-12-29', now: new Date(), userId: ME, isAdmin: true, events: [], polls: [p] as never, ...over }).map((i) => i.kind);
  const none = poll([opt(28), opt(30)], CLOSED);
  it('nobody is asked for a vote that can’t be given any more', () => {
    expect(turn(none, { isAdmin: false })).toEqual([]);
    expect(turn(none, { isAdmin: false, voting: new Set(['p1']) })).toEqual([]);
    expect(turn(none, { polls: [], elsewhere: { events: [], possible: [], polls: [{ ...none, bandName: 'Night Owls' }] } as never })).toEqual([]);
  });
  it('an admin locks in a date, also when nobody voted: the poll is not forgotten', () => {
    expect(turn(poll([opt(30, by('u2'))], CLOSED))).toEqual(['lock']);
    expect(turn(none)).toEqual(['lock']);
    expect(turn(poll([opt(28)], CLOSED))).toEqual([]);
  });
  it('still open, or closed by this phone’s own sums only: the vote is asked for', () => {
    expect(turn(poll([opt(30)], { vote_deadline: '2026-12-31T04:00:00Z' }))).toEqual(['vote']);
    expect(turn(poll([opt(30)], { vote_by: '2026-12-28' }))).toEqual(['vote']);
  });
  it('the list is read again at the minute a vote closes', () => {
    const at = new Date(2026, 11, 29, 12);
    const closes = new Date(2026, 11, 29, 18);
    expect(nextTurnChange(at, { events: [], polls: [{ ...none, vote_deadline: closes.toISOString() }] } as never).getTime()).toBe(closes.getTime() + 1);
  });
});

describe('the inbox', () => {
  const notice = { id: 'n1', type: 'rehearsal_poll', read: false, created_at: '2026-12-20T10:00:00Z', data: { poll_id: 'p1' } };
  const state = (p: RehearsalPoll, voting = false) => rowState(notice, { userId: ME, poll: p, voting, today: '2026-12-29' });
  it('asks while a date is left', () => {
    expect(pollStillAsks('rehearsal_poll', poll([opt(28), opt(29)]), ME)).toBe(true);
    expect(state(poll([opt(28), opt(29)])).kind).toBe('poll');
  });
  it('every date gone: over, "Voting closed"', () => {
    const over = poll([opt(27), opt(28)]);
    expect(pollStillAsks('rehearsal_poll', over, ME)).toBe(false);
    expect(state(over)).toEqual({ kind: 'over', why: 'closed' });
    expect(state(over, true)).toEqual({ kind: 'over', why: 'closed' });
  });
});

describe('a vote on a passed date stays as it was given', () => {
  const run = async (tap: (s: PollVoteSync, p: PollLike) => void) => {
    const steps: VoteStep[] = [];
    const sync = new PollVoteSync(async (step) => {
      steps.push(step);
      return { error: null };
    });
    const p = poll([opt(28, { has_voted: true }), opt(29, { has_voted: true }), opt(30)]);
    tap(sync, p);
    await new Promise((r) => setTimeout(r, 0));
    return { steps, overlay: sync.overlay };
  };
  it('a tap on it changes nothing (the screen was open since yesterday)', async () => {
    expect((await run((s, p) => s.toggle(p, 'd28'))).steps).toEqual([]);
  });
  it('"None of these dates" takes back only the votes for the dates left', async () => {
    const { steps, overlay } = await run((s, p) => s.noneWork(p));
    expect(overlay).toEqual({ votes: { d29: false, d30: false }, declined: true });
    expect(steps).toEqual([{ kind: 'none', optionIds: ['d29', 'd30'] }]);
  });
});
