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
const bleStub: { status: string } & Record<string, unknown> = { status: 'off', publish: () => {}, publishLive: () => {}, burst: () => {}, clock: null };
vi.mock('../useStageBle', () => ({ useStageBle: () => bleStub }));

import { useStageLive } from '../useStageLive';
import { reportNetworkStatus } from '@/lib/offline/networkState';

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
afterEach(() => {
  vi.useRealTimers();
  bleStub.status = 'off';
  reportNetworkStatus(true);
});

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

// The fourth walk (Dec 28), X1: no signal, Next, and 8 s later the old song was back, at every Next.
describe('no signal on this phone, before the channel notices', () => {
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const signal = (on: boolean) => act(() => reportNetworkStatus(on));
  const pair = () => {
    const leader = phone(true);
    const singer = phone(false);
    act(() => leader.result.current.select(0));
    return { leader, singer: () => singer.result.current };
  };

  it('a step stays, and the next one too: no countdown, no jump back', () => {
    const { singer } = pair();
    signal(false);
    act(() => singer().go(1));
    expect(singer().peekUntil).toBeNull();
    wait(30_000);
    act(() => singer().touchPeek());
    act(() => singer().go(1));
    expect(singer().peekUntil).toBeNull();
    wait(30_000);
    expect(singer().currentId).toBe('row-3');
  });

  it('the signal back: the usual line first, then the band’s song', () => {
    const { leader, singer } = pair();
    signal(false);
    act(() => singer().go(1));
    wait(60_000);
    signal(true);
    expect(singer().currentId).toBe('row-2');
    expect(singer().followMode).toBe('peeking');
    expect(singer().peekUntil).toBe(Date.now() + 8000);
    act(() => leader.result.current.select(2));
    expect(singer().currentId).toBe('row-2');
    wait(8_100);
    expect(singer().followMode).toBe('following');
    expect(singer().currentId).toBe('row-3');
  });

  it('…or "Stay here", as ever', () => {
    const { singer } = pair();
    signal(false);
    act(() => singer().go(1));
    signal(true);
    act(() => singer().stayHere());
    wait(30_000);
    expect(singer().currentId).toBe('row-2');
  });

  it('the signal goes while the countdown runs: it stops there', () => {
    const { singer } = pair();
    act(() => singer().go(1));
    wait(5_000);
    signal(false);
    wait(30_000);
    expect(singer().currentId).toBe('row-2');
    signal(true);
    wait(7_900);
    expect(singer().currentId).toBe('row-2');
    wait(200);
    expect(singer().currentId).toBe('row-1');
  });

  it.each([2_000, 3_000, 20_000])('the signal away %d ms and nothing touched: still following, never detached', (ms) => {
    const { leader, singer } = pair();
    signal(false);
    wait(ms);
    expect(singer().followMode).toBe('following');
    signal(true);
    expect(singer().followMode).toBe('following');
    expect(singer().peekUntil).toBeNull();
    act(() => leader.result.current.select(2));
    expect(singer().currentId).toBe('row-3');
  });

  it('following by Bluetooth with no internet: a step is a look ahead, back by itself', () => {
    bleStub.status = 'connected';
    const { singer } = pair();
    signal(false);
    act(() => singer().go(1));
    expect(singer().peekUntil).toBe(Date.now() + 8000);
    wait(8_100);
    expect(singer().followMode).toBe('following');
    expect(singer().currentId).toBe('row-1');
  });

  it('Bluetooth finds the leader while they are away: the usual line starts there', () => {
    const leader = phone(true);
    const singer = phone(false);
    act(() => leader.result.current.select(0));
    signal(false);
    act(() => singer.result.current.go(1));
    expect(singer.result.current.peekUntil).toBeNull();
    bleStub.status = 'connected';
    singer.rerender();
    expect(singer.result.current.peekUntil).toBe(Date.now() + 8000);
  });

  it('the leader with no signal moves on as before', () => {
    const { leader } = pair();
    signal(false);
    act(() => leader.result.current.go(1));
    expect(leader.result.current.currentId).toBe('row-2');
    expect(leader.result.current.followMode).toBe('following');
  });
});
