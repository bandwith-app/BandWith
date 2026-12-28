import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import React from 'react';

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
/** While set, what is sent waits here: two phones tapping at the same moment. */
let crossing: (() => void)[] | null = null;
const bus = {
  send(from: string, topic: string, event: string, payload: unknown) {
    if (crossing) return void crossing.push(() => bus.deliver(from, topic, event, payload));
    bus.deliver(from, topic, event, payload);
  },
  deliver(from: string, topic: string, event: string, payload: unknown) {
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
        track: async (meta?: { lead?: boolean; name?: string }) => {
          if (!stage) return;
          (phone as { lead?: boolean }).lead = meta?.lead === true;
          (phone as { name?: string }).name = meta?.name;
          const tell = (to: typeof phone, from: typeof phone) =>
            to.handlers.filter((h) => h.type === 'presence' && h.event === 'join').forEach((h) => h.cb({ key: from.key, newPresences: [{ lead: (from as { lead?: boolean }).lead, name: (from as { name?: string }).name }] }));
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
    removeChannel: async (ch: { __phone: { key: string; topic: string; handlers: Handler[] } }) => {
      const i = phones.findIndex((p) => p === ch.__phone);
      if (i >= 0) phones.splice(i, 1);
      // Like Supabase presence: the others hear that a phone on the stage topic left.
      if (i < 0 || !ch.__phone.handlers.some((h) => h.type === 'presence')) return;
      for (const p of phones)
        if (p.topic === ch.__phone.topic) p.handlers.filter((h) => h.type === 'presence' && h.event === 'leave').forEach((h) => h.cb({ key: ch.__phone.key, currentPresences: [] }));
    },
  },
}));
// Stable functions, like the real hook's.
const bleStub = { status: 'off', publish: () => {}, publishLive: () => {}, burst: () => {}, clock: null };
// Like the real hook: a phone's publish serves a state only while that render says it leads
// (useStageBle's `publish`: `if (!isLeader) return`). What a leading phone served, in order.
const bleServed: { songId: string | null | undefined; from: string }[] = [];
const bleLeading = { ...bleStub, publish: (s: { songId?: string | null; from: string }) => bleServed.push({ songId: s.songId, from: s.from }) };
vi.mock('../useStageBle', () => ({ useStageBle: (o: { isLeader: boolean }) => (o.isLeader ? bleLeading : bleStub) }));

// Each phone's account name, read once when the phone opens Live (C-4).
let nextName = 'Maya Chen';
vi.mock('@/lib/AuthContext', () => ({
  useOptionalAuth: () => {
    const name = React.useRef(nextName);
    return { profile: { full_name: name.current } };
  },
}));

import { useStageLive } from '../useStageLive';

// Audit 12-15 C-3 (owner's decision): one Live leader at a time. Another admin
// who opens Live follows, and takes the lead only on purpose; the leader is told.
// C-4: the follow line names the leader. Made-up set for a Hoboken bar gig.
const SONGS = [
  { id: 'row-1', songId: 'song-1' },
  { id: 'row-2', songId: 'song-2' },
  { id: 'row-3', songId: 'song-3' },
];
const phone = (name: string, isLeader = true) => {
  nextName = name;
  return renderHook(() => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: SONGS, open: true, isLeader }));
};

beforeEach(() => {
  phones.length = 0;
  bleServed.length = 0;
  for (const k of Object.keys(skew)) delete skew[k];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('one Live leader at a time (C-3, C-4)', () => {
  it('a second admin opening Live follows the leader, named, and can only take the lead on purpose', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.go(1));
    act(() => vi.advanceTimersByTime(4_500)); // a lead beat names her
    const sam = phone('Sam Ortiz');
    act(() => vi.advanceTimersByTime(4_500));
    expect(sam.result.current.isLeader).toBe(false);
    expect(sam.result.current.canTakeLead).toBe(true);
    expect(sam.result.current.leaderName).toBe('Maya');
    expect(sam.result.current.index).toBe(1);
    // Sam's tap is his own look, not the band's song.
    act(() => sam.result.current.go(1));
    expect(maya.result.current.index).toBe(1);
    expect(maya.result.current.isLeader).toBe(true);
    // A phone that just opened is not told anything was taken.
    expect(sam.result.current.leadTaken).toBeNull();
  });

  it('Take the lead: the band follows the new leader; the old one follows too and is told who', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.go(1));
    act(() => vi.advanceTimersByTime(4_500));
    const sam = phone('Sam Ortiz');
    const member = phone('Lee Park', false);
    act(() => vi.advanceTimersByTime(6_000));
    act(() => sam.result.current.takeLead());
    expect(sam.result.current.isLeader).toBe(true);
    expect(maya.result.current.isLeader).toBe(false);
    expect(maya.result.current.canTakeLead).toBe(true);
    expect(maya.result.current.leadTaken?.name).toBe('Sam');
    act(() => sam.result.current.go(1));
    expect(member.result.current.index).toBe(2);
    expect(maya.result.current.index).toBe(2);
    act(() => vi.advanceTimersByTime(4_500));
    expect(member.result.current.leaderName).toBe('Sam');
  });

  // Codex audit 12-17 (03 #2): offline, a standby admin's Take the lead went out on the channel
  // only. The Bluetooth send ran with the render before it (a follower's publish, which serves
  // nothing), and the next start as leader served "leading nothing": phones in Bluetooth reach
  // missed the takeover until the next song change.
  it('Take the lead goes out over Bluetooth too, with the band\'s song', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.go(1));
    act(() => vi.advanceTimersByTime(4_500));
    const sam = phone('Sam Ortiz');
    act(() => vi.advanceTimersByTime(6_000));
    const before = bleServed.length;
    act(() => sam.result.current.takeLead());
    expect(sam.result.current.isLeader).toBe(true);
    const served = bleServed.slice(before);
    expect(served.map((x) => x.songId)).toContain('row-2');
  });

  // Codex audit 12-17 (03 #3): a standby admin's own beat light is theirs. When someone joined,
  // the presence handler sent this phone's running click to everyone, checked on "may lead"
  // (an admin) instead of "leads now": the band, the leader too, took a private click.
  it("a standby admin's own click stays on their phone when someone joins", () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.go(1));
    act(() => vi.advanceTimersByTime(4_500));
    const sam = phone('Sam Ortiz');
    act(() => vi.advanceTimersByTime(6_000));
    expect(sam.result.current.isLeader).toBe(false);
    act(() => sam.result.current.click.setOn(true, { bpm: 92, beats: 4 }));
    expect(sam.result.current.click.state?.on).toBe(true);
    const member = phone('Lee Park', false);
    act(() => vi.advanceTimersByTime(1_000));
    expect(member.result.current.click.state).toBeNull();
    expect(maya.result.current.click.state).toBeNull();
  });

  // Codex audit 12-17 (03 #5): an admin on standby said "lead" in presence (it may lead). When the
  // leader closed Live, members still counted a leader here: "Following Maya" for good, and a look
  // at another song came back to her last one. Presence says who leads now.
  it('the leader leaves with an admin on standby: members no longer follow anyone', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.go(1));
    act(() => vi.advanceTimersByTime(4_500));
    const sam = phone('Sam Ortiz');
    const member = phone('Lee Park', false);
    act(() => vi.advanceTimersByTime(6_000));
    expect(sam.result.current.isLeader).toBe(false);
    expect(member.result.current.leaderHere).toBe(true);
    act(() => maya.unmount());
    act(() => vi.advanceTimersByTime(20_000));
    expect(member.result.current.leaderHere).toBe(false);
    expect(sam.result.current.leaderHere).toBe(false);
    // Sam takes the lead: the band has a leader again.
    act(() => sam.result.current.takeLead());
    act(() => vi.advanceTimersByTime(4_500));
    expect(member.result.current.leaderHere).toBe(true);
    expect(member.result.current.leaderName).toBe('Sam');
  });

  // E7 (the walk of Dec 27): the leader's phone dies, and who could take over read "Waiting for the leader".
  it('the lead is open only once the leader has been away a while, never for a blip of the signal', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.go(1));
    act(() => vi.advanceTimersByTime(4_500));
    const sam = phone('Sam Ortiz');
    const member = phone('Lee Park', false);
    act(() => vi.advanceTimersByTime(6_000));
    expect(sam.result.current.leadOpen).toBe(false);
    act(() => maya.unmount());
    act(() => vi.advanceTimersByTime(9_000));
    expect(sam.result.current.leaderHere).toBe(false);
    expect(sam.result.current.leadOpen).toBe(false);
    // Back before the ten seconds are over: nobody was ever asked to take over.
    const again = phone('Maya Chen');
    act(() => vi.advanceTimersByTime(30_000));
    expect([sam.result.current.leadOpen, again.result.current.leadOpen].filter(Boolean)).toHaveLength(0);
    act(() => again.unmount());
    act(() => vi.advanceTimersByTime(10_500));
    expect(sam.result.current.leadOpen).toBe(true);
    expect(member.result.current.leadOpen).toBe(false);
    act(() => sam.result.current.takeLead());
    expect(sam.result.current.leadOpen).toBe(false);
  });

  it('two take the lead at the same moment: one leads, the other follows and is told who, and the band agrees', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.go(1));
    act(() => vi.advanceTimersByTime(4_500));
    const sam = phone('Sam Ortiz');
    const ana = phone('Ana Ruiz');
    const member = phone('Lee Park', false);
    act(() => vi.advanceTimersByTime(6_000));
    act(() => maya.unmount());
    act(() => vi.advanceTimersByTime(11_000));
    crossing = [];
    act(() => {
      sam.result.current.takeLead();
      ana.result.current.takeLead();
    });
    const sent = crossing;
    crossing = null;
    act(() => sent.forEach((go) => go()));
    act(() => vi.advanceTimersByTime(9_000));
    const [leader, other] = sam.result.current.isLeader ? [sam, ana] : [ana, sam];
    expect(leader.result.current.isLeader).toBe(true);
    expect(other.result.current.isLeader).toBe(false);
    expect(other.result.current.leaderName).toBe(leader === sam ? 'Sam' : 'Ana');
    act(() => leader.result.current.go(1));
    expect([other, member].map((p) => p.result.current.index)).toEqual([2, 2]);
  });

  it('a member never gets Take the lead', () => {
    phone('Maya Chen');
    const member = phone('Lee Park', false);
    expect(member.result.current.canTakeLead).toBe(false);
  });
});
