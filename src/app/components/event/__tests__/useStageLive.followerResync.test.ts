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
import { startPlayhead } from '@/lib/playhead';

/**
 * 12-14 store capture (two phones on a Brooklyn rooftop set): a follower's lit
 * line and chords stayed dark until the leader pressed Stop and Play again.
 * - After a peek, the follower said "Following" but stayed on the song it
 *   looked at, while the leader's playhead ran on another: nothing to light.
 * - With no leader on the channel or linked (offline), "Following" stayed and
 *   Next opened a peek that came back to nothing.
 */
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

describe('useStageLive v2: the follower lands back on the playing song', () => {
  it("back from a peek, it is on the song the leader's playhead plays, even if the leader never changed song", () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.playhead.set(startPlayhead({ from: 'x', songId: 'row-1', bpm: 100, startAt: Date.now() })));
    act(() => member.result.current.go(1));
    expect(member.result.current.currentId).toBe('row-2');
    act(() => vi.advanceTimersByTime(8_100));
    expect(member.result.current.followMode).toBe('following');
    expect(member.result.current.currentId).toBe('row-1');
    expect(member.result.current.playhead.state).toMatchObject({ on: true, songId: 'row-1' });
  });

  it('back from a peek with nothing playing and no move from the leader: on the song it was on before', () => {
    phone(true);
    const member = phone(false);
    act(() => member.result.current.go(2));
    expect(member.result.current.currentId).toBe('row-3');
    act(() => member.result.current.setFollowing(true));
    expect(member.result.current.currentId).toBe('row-1');
  });

  it("the leader's playhead on another song than the one shown: a follower goes to it (a missed move)", () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.select(0));
    // The leader's move to row-3 never reached this phone; its playhead does.
    act(() => leader.result.current.playhead.set(startPlayhead({ from: 'x', songId: 'row-3', bpm: 100, startAt: Date.now() })));
    expect(member.result.current.currentId).toBe('row-3');
  });

  it("while peeking, the leader's playhead doesn't pull the follower away from the song it looks at", () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => member.result.current.go(1));
    act(() => leader.result.current.playhead.set(startPlayhead({ from: 'x', songId: 'row-3', bpm: 100, startAt: Date.now() })));
    expect(member.result.current.currentId).toBe('row-2');
    expect(member.result.current.followMode).toBe('peeking');
  });
});

describe('useStageLive v2: no leader connected', () => {
  it('Next moves the follower like solo mode: no peek, nothing to come back to', () => {
    const member = phone(false);
    expect(member.result.current.leaderHere).toBe(false);
    act(() => member.result.current.go(1));
    expect(member.result.current.currentId).toBe('row-2');
    expect(member.result.current.followMode).toBe('following');
    expect(member.result.current.peekUntil).toBeNull();
    act(() => vi.advanceTimersByTime(10_000));
    expect(member.result.current.currentId).toBe('row-2');
    act(() => member.result.current.go(1));
    expect(member.result.current.currentId).toBe('row-3');
  });

  it('once a leader is here, a step is a peek again and the leader leads', () => {
    const member = phone(false);
    act(() => member.result.current.go(1));
    const leader = phone(true);
    expect(member.result.current.leaderHere).toBe(true);
    act(() => leader.result.current.select(2));
    expect(member.result.current.currentId).toBe('row-3');
    act(() => member.result.current.go(-1));
    expect(member.result.current.followMode).toBe('peeking');
  });
});
