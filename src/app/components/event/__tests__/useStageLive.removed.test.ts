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
/** Who told their place. */
const told: string[] = [];
/** The band is on 1.0.36: nobody knows the 'resume' event. */
let deaf = false;
const bus = {
  send(from: string, topic: string, event: string, payload: unknown) {
    sent.push(event);
    if (event === 'resume') told.push(from);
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

import { useStageLive } from '../useStageLive';
import { startPlayhead, stopPlayhead } from '@/lib/playhead';

// The current song is taken out of the setlist by someone else, mid-show (review of Live, Dec 26): the
// deleted row stayed "current" inside, so removing an earlier song later jumped one song ahead.
// Made-up set for a Hoboken bar gig.
type Row = { id: string; songId: string; title: string; bpm?: number; lyrics?: string; durationSeconds?: number };
const TITLES = ['Harbor Lights', 'Paper Boats', 'First Light', 'River Street', 'Last Train'];
const SONGS: Row[] = TITLES.map((title, i) => ({ id: `row-${i + 1}`, songId: `song-${i + 1}`, title, durationSeconds: 180 }));
const without = (...ids: string[]) => SONGS.filter((s) => !ids.includes(s.id));
type Props = { isLeader: boolean; songs: Row[]; track?: string | null; open?: boolean };
const phone = (name: string, isLeader: boolean, over: Partial<Props> = {}) => {
  nextName = name;
  const p: Props = { isLeader, songs: SONGS, ...over };
  const hook = renderHook((q: Props) => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', open: true, ...q }), { initialProps: p });
  return { ...hook, set: (next: Partial<Props>) => { Object.assign(p, next); hook.rerender({ ...p }); } };
};
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const states = () => sent.filter((e) => e === 'state').length;
type Phone = ReturnType<typeof phone>;
const at = (p: Phone) => p.result.current.currentId;
const play = (p: Phone, songId: string) =>
  act(() => p.result.current.playhead.set(startPlayhead({ from: p.result.current.clientId, songId, bpm: 120, startAt: performance.timeOrigin + performance.now() })));

beforeEach(() => {
  localStorage.clear();
  phones.length = 0;
  sent.length = 0;
  told.length = 0;
  deaf = false;
  bleServed.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the current song is removed from the setlist while Live is open', () => {
  it('leader: the song shown is the current one, sent to the band, and says which was removed', () => {
    const lead = phone('Maya Chen', true);
    act(() => lead.result.current.select(2));
    const before = states();
    lead.set({ songs: without('row-3') });
    expect(at(lead)).toBe('row-4');
    expect(lead.result.current.removed?.title).toBe('First Light');
    expect(states()).toBe(before + 1);
    // An earlier song removed later: the song stays, it doesn't jump one ahead.
    lead.set({ songs: without('row-3', 'row-1') });
    expect(at(lead)).toBe('row-4');
    act(() => lead.result.current.go(1));
    expect(at(lead)).toBe('row-5');
  });

  it('a follower stays with the leader, also when only its own setlist has caught up', () => {
    const lead = phone('Maya Chen', true);
    const sax = phone('Leo Park', false);
    act(() => lead.result.current.select(2));
    sax.set({ songs: without('row-3') });
    expect(at(sax)).toBe('row-4');
    expect(sax.result.current.removed?.title).toBe('First Light');
    lead.set({ songs: without('row-3') });
    lead.set({ songs: without('row-3', 'row-1') });
    sax.set({ songs: without('row-3', 'row-1') });
    expect([at(lead), at(sax)]).toEqual(['row-4', 'row-4']);
    expect(sax.result.current.following).toBe(true);
  });

  it('a follower who joins later lands on the band’s song, not on the first', () => {
    const lead = phone('Maya Chen', true);
    act(() => lead.result.current.select(2));
    lead.set({ songs: without('row-3') });
    const late = phone('Leo Park', false, { songs: without('row-3') });
    wait(3_000);
    expect(at(late)).toBe('row-4');
    expect(late.result.current.removed).toBeNull();
  });

  it('…also while the band still plays the removed song', () => {
    const lead = phone('Maya Chen', true);
    act(() => lead.result.current.select(2));
    play(lead, 'row-3');
    lead.set({ songs: without('row-3') });
    const late = phone('Leo Park', false, { songs: without('row-3') });
    wait(3_000);
    expect(at(late)).toBe('row-4');
  });

  it('two removed in a row, and two at once', () => {
    const lead = phone('Maya Chen', true);
    const sax = phone('Leo Park', false);
    act(() => lead.result.current.select(1));
    for (const p of [lead, sax]) p.set({ songs: without('row-2') });
    expect([at(lead), at(sax)]).toEqual(['row-3', 'row-3']);
    for (const p of [lead, sax]) p.set({ songs: without('row-2', 'row-3', 'row-4') });
    expect([at(lead), at(sax)]).toEqual(['row-5', 'row-5']);
    expect(lead.result.current.removed?.title).toBe('First Light');
  });

  it('the last song: the one before it', () => {
    const lead = phone('Maya Chen', true);
    const sax = phone('Leo Park', false);
    act(() => lead.result.current.select(4));
    for (const p of [lead, sax]) p.set({ songs: without('row-5') });
    expect([at(lead), at(sax)]).toEqual(['row-4', 'row-4']);
    for (const p of [lead, sax]) p.set({ songs: without('row-5', 'row-1') });
    expect([at(lead), at(sax)]).toEqual(['row-4', 'row-4']);
  });

  it('the only song: nothing is current, and one added later is', () => {
    const lead = phone('Maya Chen', true, { songs: [SONGS[0]] });
    act(() => lead.result.current.select(0));
    lead.set({ songs: [] });
    expect(at(lead)).toBeNull();
    expect(lead.result.current.removed?.title).toBe('Harbor Lights');
    lead.set({ songs: [SONGS[3], SONGS[4]] });
    expect(at(lead)).toBe('row-4');
  });

  it('the first song, nobody moved yet: the next one, said on screen, nothing sent', () => {
    const lead = phone('Maya Chen', true);
    lead.set({ songs: without('row-1') });
    expect(at(lead)).toBe('row-2');
    expect(lead.result.current.removed?.title).toBe('Harbor Lights');
    expect(states()).toBe(0);
  });

  it('while it plays nothing moves, on any phone; stopped, the band goes on', () => {
    const lead = phone('Maya Chen', true);
    const sax = phone('Leo Park', false);
    act(() => lead.result.current.select(2));
    play(lead, 'row-3');
    for (const p of [lead, sax]) p.set({ songs: without('row-3') });
    wait(30_000);
    expect([at(lead), at(sax)]).toEqual(['row-3', 'row-3']);
    expect(lead.result.current.songs.map((s) => s.id)).toEqual(['row-1', 'row-2', 'row-3', 'row-4', 'row-5']);
    expect(lead.result.current.savedSongs).toHaveLength(4);
    expect(lead.result.current.removed).toBeNull();
    act(() => lead.result.current.playhead.set(stopPlayhead(lead.result.current.playhead.state!)));
    expect([at(lead), at(sax)]).toEqual(['row-4', 'row-4']);
    expect(lead.result.current.songs).toHaveLength(4);
    expect(lead.result.current.removed?.title).toBe('First Light');
  });

  it('played to its end: the band goes on by itself', () => {
    const lead = phone('Maya Chen', true);
    act(() => lead.result.current.select(2));
    play(lead, 'row-3');
    lead.set({ songs: without('row-3') });
    wait(170_000);
    expect(at(lead)).toBe('row-3');
    wait(15_000);
    expect(at(lead)).toBe('row-4');
    expect(lead.result.current.playhead.state?.on).toBe(false);
  });

  it('Next while it still plays goes to the song after it', () => {
    const lead = phone('Maya Chen', true);
    act(() => lead.result.current.select(2));
    play(lead, 'row-3');
    lead.set({ songs: without('row-3') });
    act(() => lead.result.current.go(1));
    expect(at(lead)).toBe('row-4');
    expect(lead.result.current.songs).toHaveLength(4);
  });

  it('the stage manager’s track of the removed song plays to its end first', () => {
    const lead = phone('Maya Chen', true);
    act(() => lead.result.current.select(2));
    lead.set({ track: 'row-3' });
    lead.set({ songs: without('row-3') });
    wait(60_000);
    expect(at(lead)).toBe('row-3');
    lead.set({ track: null });
    expect(at(lead)).toBe('row-4');
    expect(lead.result.current.removed?.title).toBe('First Light');
  });

  it('a song played off the setlist, its row still on the way, is left alone', () => {
    const lead = phone('Maya Chen', true);
    const sax = phone('Leo Park', false);
    act(() => lead.result.current.select(1));
    wait(6_000);
    const order = ['row-1', 'row-2', 'row-9', 'row-3', 'row-4', 'row-5'];
    act(() => lead.result.current.jumpTo('row-9', order));
    expect([at(lead), at(sax)]).toEqual(['row-2', 'row-2']);
    expect(lead.result.current.removed).toBeNull();
    const added = { id: 'row-9', songId: 'song-9', title: 'Encore' };
    for (const p of [lead, sax]) p.set({ songs: [...SONGS.slice(0, 2), added, ...SONGS.slice(2)] });
    expect([at(lead), at(sax)]).toEqual(['row-9', 'row-9']);
  });

  it('an order moved tonight doesn’t hold back later changes once a song of it is removed', () => {
    const lead = phone('Maya Chen', true);
    const sax = phone('Leo Park', false);
    act(() => lead.result.current.select(0));
    act(() => lead.result.current.move(4, 1));
    const moved = [SONGS[0], SONGS[4], SONGS[1], SONGS[3]];
    sax.set({ songs: moved });
    sax.set({ songs: [SONGS[0], SONGS[1], SONGS[4], SONGS[3]] });
    expect(sax.result.current.songs.map((s) => s.id)).toEqual(['row-1', 'row-2', 'row-5', 'row-4']);
  });

  it('a reload that finds nothing for a moment removes no song', () => {
    const lead = phone('Maya Chen', true);
    act(() => lead.result.current.select(2));
    const before = states();
    lead.set({ songs: [] });
    lead.set({ songs: SONGS });
    expect(at(lead)).toBe('row-3');
    expect(lead.result.current.removed).toBeNull();
    expect(states()).toBe(before);
  });

  it('the leader’s next move still wins', () => {
    const lead = phone('Maya Chen', true);
    const sax = phone('Leo Park', false);
    act(() => lead.result.current.select(2));
    sax.set({ songs: without('row-3') });
    act(() => lead.result.current.select(0));
    expect(at(sax)).toBe('row-1');
  });
});
