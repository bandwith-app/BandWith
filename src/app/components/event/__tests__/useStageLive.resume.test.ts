import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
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
/** Every broadcast, by event. */
const sent: string[] = [];
/** The band is on 1.0.36: nobody knows the 'resume' event. */
let deaf = false;
const bus = {
  send(from: string, topic: string, event: string, payload: unknown) {
    sent.push(event);
    if (event === 'resume' && deaf) return;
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

import { useStageLive, RESUME_EVENT } from '../useStageLive';

// Daily use trial, Dec 22 (S2): the leader closed Live at song 3, opened it again and
// was at song 1, still leading; the next Next took the band to song 2.
// Made-up set for a Hoboken bar gig.
const SONGS = ['1', '2', '3', '4', '5'].map((n) => ({ id: `row-${n}`, songId: `song-${n}` }));
const night = { id: 'gig-1:2026-12-22' };
type Props = { open: boolean; songs: typeof SONGS; setlistId: string; resume: { id: string; start?: number | null } };
const phone = (name: string, isLeader = true, over: Partial<Props> = {}) => {
  nextName = name;
  return renderHook((p: Props) => useStageLive({ eventId: 'gig-1', isLeader, ...p }), {
    initialProps: { open: true, songs: SONGS, setlistId: 'list-1', resume: night, ...over },
  });
};
const props = (over: Partial<Props> = {}): Props => ({ open: true, songs: SONGS, setlistId: 'list-1', resume: night, ...over });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const states = () => sent.filter((e) => e === 'state').length;

beforeEach(() => {
  localStorage.clear();
  phones.length = 0;
  sent.length = 0;
  deaf = false;
  bleServed.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Live opens on the song where it was', () => {
  it('closed at song 3 and opened again: song 3, nothing sent; Next is song 4 for the band', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    act(() => maya.result.current.select(2));
    expect(lee.result.current.index).toBe(2);
    maya.rerender(props({ open: false }));
    wait(60_000);
    const before = states();
    maya.rerender(props());
    expect(maya.result.current.index).toBe(2);
    expect(maya.result.current.resumed).toBe(true);
    expect(maya.result.current.isLeader).toBe(true);
    wait(6_000);
    expect(states()).toBe(before);
    expect(sent.some((e) => ['click', 'playhead', 'countin'].includes(e))).toBe(false);
    expect(lee.result.current.index).toBe(2);
    act(() => maya.result.current.go(1));
    expect(lee.result.current.index).toBe(3);
    expect(maya.result.current.resumed).toBe(false);
  });

  it('the phone closed the app: the same', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    maya.unmount();
    expect(phone('Maya Chen').result.current.index).toBe(2);
  });

  it('the setlist arrives after Live is open', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    maya.unmount();
    const again = phone('Maya Chen', true, { songs: [] });
    again.rerender(props());
    expect(again.result.current.index).toBe(2);
  });

  it('reordered: the song, not its number', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    maya.unmount();
    const moved = phone('Maya Chen', true, { songs: [SONGS[1], SONGS[2], SONGS[0], SONGS[3], SONGS[4]] });
    expect(moved.result.current.currentId).toBe('row-3');
    moved.unmount();
    // In the order it has now, 'row-1' comes after it.
    expect(phone('Maya Chen', true, { songs: SONGS.filter((s) => s.id !== 'row-3') }).result.current.currentId).toBe('row-1');
  });

  it('the song was removed: the next one still there', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    maya.unmount();
    expect(phone('Maya Chen', true, { songs: SONGS.filter((s) => s.id !== 'row-3') }).result.current.currentId).toBe('row-4');
  });

  it('never at the next rehearsal, a day later, or on another setlist', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    maya.unmount();
    const next = phone('Maya Chen', true, { resume: { id: 'gig-1:2026-12-29' } });
    expect(next.result.current.index).toBe(0);
    next.unmount();
    const other = phone('Maya Chen', true, { setlistId: 'list-2' });
    expect(other.result.current.index).toBe(0);
    other.unmount();
    wait(24 * 3600_000);
    expect(phone('Maya Chen').result.current.index).toBe(0);
  });

  it('opening it again and again does not keep an old place alive', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    for (let i = 0; i < 3; i += 1) {
      maya.rerender(props({ open: false }));
      wait(2.5 * 3600_000);
      maya.rerender(props());
    }
    expect(maya.result.current.index).toBe(0);
  });

  it('another admin leads now: their song wins, this phone follows', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    maya.rerender(props({ open: false }));
    const sam = phone('Sam Ortiz');
    act(() => sam.result.current.select(4));
    maya.rerender(props());
    wait(100);
    expect(maya.result.current.index).toBe(4);
    expect(maya.result.current.isLeader).toBe(false);
    expect(maya.result.current.resumed).toBe(false);
    wait(6_000);
    expect(sam.result.current.index).toBe(4);
    expect(sam.result.current.isLeader).toBe(true);
    expect(sent).not.toContain(RESUME_EVENT);
  });

  it('who opens Live after the leader came back lands on the leader\'s song', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    maya.unmount();
    wait(60_000);
    const back = phone('Maya Chen');
    wait(3_000);
    localStorage.clear();
    const lee = phone('Lee Park', false);
    wait(100);
    expect(lee.result.current.index).toBe(2);
    expect(lee.result.current.resumed).toBe(false);
    expect(lee.result.current.following).toBe(true);
    act(() => back.result.current.go(1));
    expect(lee.result.current.index).toBe(3);
  });

  it('an old place moves nobody: the band went on with another admin', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    maya.unmount();
    const kept = localStorage.getItem('bw-stage-place')!;
    wait(1_000);
    const sam = phone('Sam Ortiz');
    const lee = phone('Lee Park', false);
    wait(3_000);
    act(() => sam.result.current.select(4));
    sam.unmount();
    localStorage.setItem('bw-stage-place', kept);
    phone('Maya Chen');
    wait(6_000);
    expect(sent).toContain(RESUME_EVENT);
    expect(lee.result.current.index).toBe(4);
  });

  it('a member looking at another song is not taken away from it', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    act(() => maya.result.current.select(2));
    act(() => lee.result.current.setFollowing(false));
    act(() => lee.result.current.select(0));
    maya.rerender(props({ open: false }));
    maya.rerender(props());
    wait(6_000);
    expect(lee.result.current.index).toBe(0);
  });

  it('a band on 1.0.36: nothing changes for it, and Next takes it on', () => {
    deaf = true;
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    act(() => maya.result.current.select(2));
    maya.rerender(props({ open: false }));
    maya.rerender(props());
    wait(6_000);
    expect(lee.result.current.index).toBe(2);
    act(() => maya.result.current.go(1));
    expect(lee.result.current.index).toBe(3);
  });

  it('no internet: the place is served over Bluetooth, once no leader was heard', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    maya.unmount();
    bleServed.length = 0;
    phone('Maya Chen');
    expect(bleServed).toHaveLength(0);
    wait(3_000);
    expect(bleServed.map((s) => s.songId)).toEqual(['row-3']);
  });

  it('Start from the top: the leader takes the band to the first song not struck off', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    act(() => maya.result.current.toggleSkip(0));
    act(() => maya.result.current.select(2));
    maya.rerender(props({ open: false }));
    maya.rerender(props());
    act(() => maya.result.current.startOver());
    expect(maya.result.current.index).toBe(1);
    expect(lee.result.current.index).toBe(1);
    expect(maya.result.current.resumed).toBe(false);
  });

  it('a member alone: their place comes back; from the top they still follow a leader who comes', () => {
    const lee = phone('Lee Park', false);
    act(() => lee.result.current.select(2));
    lee.unmount();
    const again = phone('Lee Park', false);
    expect(again.result.current.index).toBe(2);
    expect(again.result.current.resumed).toBe(true);
    act(() => again.result.current.startOver());
    expect(again.result.current.index).toBe(0);
    expect(again.result.current.following).toBe(true);
    localStorage.clear();
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(3));
    expect(again.result.current.index).toBe(3);
  });
});
