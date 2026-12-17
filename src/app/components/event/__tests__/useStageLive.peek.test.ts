import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

/**
 * A tiny stand-in for the Supabase stage channel: every hook instance is a
 * phone; a broadcast reaches the others (self: false), presence joins are
 * announced.
 */
type Handler = { type: string; event: string; cb: (msg: unknown) => void };
// One entry per channel: the stage topic and, since #283, the clock topic (members' pings) of the same phone.
const phones: { key: string; topic: string; handlers: Handler[]; lead?: boolean }[] = [];
/** The phone whose stage channel was made last: its clock channel (no presence key) comes right after. */
let lastKey = '';
/** Clock skew of a phone's pongs (its clock minus the others'). */
const skew: Record<string, number> = {};
const bus = {
  send(from: string, topic: string, event: string, payload: unknown) {
    // Answers to pings: the old event, and the one for members' pings on the clock topic (#283).
    if (event.includes('pong') && skew[from]) payload = { ...(payload as object), t1: (payload as { t1: number }).t1 + skew[from] };
    for (const p of phones)
      if (p.key !== from && p.topic === topic) p.handlers.filter((h) => h.type === 'broadcast' && h.event === event).forEach((h) => h.cb({ payload }));
  },
};
vi.mock('@/lib/supabase', () => ({
  supabase: {
    channel: (topic: string, opts: { config: { presence?: { key: string } } }) => {
      const stage = !!opts.config.presence;
      if (opts.config.presence) lastKey = opts.config.presence.key;
      const phone = { key: lastKey, topic, handlers: [] as Handler[] };
      phones.push(phone);
      const ch = {
        on(type: string, filter: { event: string }, cb: (msg: unknown) => void) {
          phone.handlers.push({ type, event: filter.event, cb });
          return ch;
        },
        subscribe(cb: (s: string) => void) {
          cb('SUBSCRIBED');
          return ch;
        },
        // Like Supabase presence: the others hear who joined (a leader says so), and the one
        // joining hears who is already there (Stage tells "no leader here" from it).
        track: async (meta?: { lead?: boolean }) => {
          if (!stage) return;
          (phone as { lead?: boolean }).lead = meta?.lead === true;
          const tell = (to: typeof phone, from: typeof phone) =>
            to.handlers.filter((h) => h.type === 'presence' && h.event === 'join').forEach((h) => h.cb({ key: from.key, newPresences: [{ lead: (from as { lead?: boolean }).lead }] }));
          for (const p of phones) {
            if (p.key === phone.key || !p.handlers.some((h) => h.type === 'presence')) continue;
            tell(p, phone);
            tell(phone, p);
          }
        },
        send: async (m: { event: string; payload: unknown }) => bus.send(phone.key, topic, m.event, m.payload),
        __phone: phone,
      };
      return ch;
    },
    removeChannel: async (ch: { __phone: { key: string; topic: string } }) => {
      const i = phones.findIndex((p) => p === ch.__phone);
      if (i >= 0) phones.splice(i, 1);
    },
  },
}));
// Stable functions, like the real hook's.
const bleStub = { status: 'off', publish: () => {}, publishLive: () => {}, burst: () => {}, clock: null };
vi.mock('../useStageBle', () => ({ useStageBle: () => bleStub }));

import { useStageLive } from '../useStageLive';

// Live v2, plan L1 (P4): a member who steps away peeks and comes back by itself.
// Made-up set for a Hoboken bar gig.
const SONGS = [
  { id: 'row-1', songId: 'song-1' },
  { id: 'row-2', songId: 'song-2' },
  { id: 'row-3', songId: 'song-3' },
];
const phone = (isLeader: boolean, v2 = true) =>
  renderHook(() => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: SONGS, open: true, isLeader, v2 }));

beforeEach(() => {
  phones.length = 0;
  for (const k of Object.keys(skew)) delete skew[k];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('useStageLive v2: follow with peek', () => {
  it("a member's own step is a peek: the leader's moves wait, then after 8 s the screen is back on the live song", () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.select(0));
    expect(member.result.current.currentId).toBe('row-1');

    act(() => member.result.current.go(1));
    expect(member.result.current.currentId).toBe('row-2');
    expect(member.result.current.followMode).toBe('peeking');
    expect(member.result.current.following).toBe(false);
    expect(member.result.current.peekUntil).toBe(Date.now() + 8000);

    // The leader moves on meanwhile: the member keeps looking at their song.
    act(() => leader.result.current.select(2));
    expect(member.result.current.currentId).toBe('row-2');

    act(() => vi.advanceTimersByTime(7_900));
    expect(member.result.current.currentId).toBe('row-2');
    act(() => vi.advanceTimersByTime(200));
    expect(member.result.current.followMode).toBe('following');
    expect(member.result.current.following).toBe(true);
    expect(member.result.current.currentId).toBe('row-3');
  });

  it('touching again while peeking restarts the countdown', () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.select(0));
    act(() => member.result.current.go(1));
    act(() => vi.advanceTimersByTime(6_000));
    act(() => member.result.current.touchPeek());
    act(() => vi.advanceTimersByTime(6_000));
    expect(member.result.current.followMode).toBe('peeking');
    // Another step restarts it too.
    act(() => member.result.current.go(1));
    expect(member.result.current.currentId).toBe('row-3');
    act(() => vi.advanceTimersByTime(7_000));
    expect(member.result.current.followMode).toBe('peeking');
    act(() => vi.advanceTimersByTime(1_100));
    expect(member.result.current.currentId).toBe('row-1');
  });

  it('"Stay here" keeps the member on their own until they tap Follow', () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.select(0));
    act(() => member.result.current.go(1));
    act(() => member.result.current.stayHere());
    expect(member.result.current.followMode).toBe('own');
    act(() => leader.result.current.select(2));
    act(() => vi.advanceTimersByTime(60_000));
    expect(member.result.current.currentId).toBe('row-2');
    // Steps while on your own stay on your own.
    act(() => member.result.current.go(-1));
    expect(member.result.current.followMode).toBe('own');
    act(() => member.result.current.setFollowing(true));
    expect(member.result.current.followMode).toBe('following');
    expect(member.result.current.currentId).toBe('row-3');
  });

  it('the pill "Follow" during a peek goes back at once', () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.select(2));
    act(() => member.result.current.select(0));
    expect(member.result.current.followMode).toBe('peeking');
    act(() => member.result.current.setFollowing(true));
    expect(member.result.current.currentId).toBe('row-3');
    expect(member.result.current.peekUntil).toBeNull();
  });

  it('the leader never peeks: their step moves the band', () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.go(1));
    expect(leader.result.current.followMode).toBe('following');
    expect(member.result.current.currentId).toBe('row-2');
  });

  it('v1 too (C-1, audit 12-15): a member\'s step is a peek, and the screen goes back to the band by itself', () => {
    const leader = phone(true, false);
    const member = phone(false, false);
    act(() => leader.result.current.select(0));
    act(() => member.result.current.go(1));
    expect(member.result.current.followMode).toBe('peeking');
    act(() => leader.result.current.select(2));
    expect(member.result.current.currentId).toBe('row-2');
    act(() => vi.advanceTimersByTime(8_100));
    expect(member.result.current.followMode).toBe('following');
    expect(member.result.current.currentId).toBe('row-3');
  });
});
