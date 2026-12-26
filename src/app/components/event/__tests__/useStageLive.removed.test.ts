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
/** What was said of the song and the order. */
const states: Record<string, unknown>[] = [];
/** Who told their place. */
const told: string[] = [];
/** The band is on 1.0.36: nobody knows the 'resume' event. */
let deaf = false;
const bus = {
  send(from: string, topic: string, event: string, payload: unknown) {
    sent.push(event);
    if ('order' in (payload as object)) states.push(payload as Record<string, unknown>);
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
// next one showed with no word, the deleted row stayed "current" inside, and removing an earlier song
// later jumped one song ahead. Nothing that comes or goes moves what is being read: the song stays, on
// every phone, until the leader moves on.
// Made-up set for a Hoboken bar gig.
type Row = { id: string; songId: string; title: string; artist?: string; lyrics?: string };
const TITLES = ['Harbor Lights', 'Paper Boats', 'First Light', 'River Street', 'Last Train'];
const SONGS: Row[] = TITLES.map((title, i) => ({ id: `row-${i + 1}`, songId: `song-${i + 1}`, title, artist: 'The Harbor Lights' }));
const without = (...ids: string[]) => SONGS.filter((s) => !ids.includes(s.id));
type Props = { isLeader: boolean; songs: Row[]; open?: boolean; unread?: boolean; readRemoved?: (row: { id: string; songId: string }) => Promise<Row | null> };
const phone = (name: string, isLeader: boolean, over: Partial<Props> = {}) => {
  nextName = name;
  const p: Props = { isLeader, songs: SONGS, ...over };
  const hook = renderHook((q: Props) => useStageLive<Row>({ eventId: 'gig-1', setlistId: 'list-1', open: true, ...q }), { initialProps: p });
  return { ...hook, set: (next: Partial<Props>) => { Object.assign(p, next); hook.rerender({ ...p }); } };
};
type Phone = ReturnType<typeof phone>;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const at = (p: Phone) => p.result.current.currentId;
const ids = (p: Phone) => p.result.current.songs.map((s) => s.id);
const next = (p: Phone, by = 1) => act(() => p.result.current.go(by));
const play = (p: Phone, songId: string) =>
  act(() => p.result.current.playhead.set(startPlayhead({ from: p.result.current.clientId, songId, bpm: 120, startAt: performance.timeOrigin + performance.now() })));
/** Leader and follower on song 3 for a while. */
const band = (from = 2) => {
  const lead = phone('Maya Chen', true);
  const sax = phone('Leo Park', false);
  act(() => lead.result.current.select(from));
  wait(6_000);
  return { lead, sax, both: (over: Partial<Props>) => [lead, sax].forEach((p) => p.set(over)) };
};

beforeEach(() => {
  localStorage.clear();
  phones.length = 0;
  sent.length = 0;
  states.length = 0;
  told.length = 0;
  deaf = false;
  bleServed.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the song on screen is removed from the setlist while Live is open', () => {
  it('it stays on every phone, said in its artist’s place, until the leader moves on; then it is gone', () => {
    const { lead, sax, both } = band();
    both({ songs: without('row-3') });
    wait(600_000);
    for (const p of [lead, sax]) {
      expect(at(p)).toBe('row-3');
      expect(ids(p)).toEqual(['row-1', 'row-2', 'row-3', 'row-4', 'row-5']);
      expect(p.result.current.songs[2]).toMatchObject({ title: 'First Light', artist: 'Removed from the setlist' });
      expect(p.result.current.removed).toBe('First Light');
      expect(p.result.current.savedSongs).toHaveLength(4);
    }
    next(lead);
    for (const p of [lead, sax]) {
      expect(at(p)).toBe('row-4');
      expect(ids(p)).toEqual(['row-1', 'row-2', 'row-4', 'row-5']);
      expect(p.result.current.removed).toBeNull();
    }
  });

  it('an older app: told its place while the band is on it, then the order without it, so nothing holds back the next change', () => {
    const { lead, both } = band();
    both({ songs: without('row-3') });
    const last = () => states[states.length - 1];
    expect(last()).toMatchObject({ songId: 'row-3', order: ['row-1', 'row-2', 'row-3', 'row-4', 'row-5'] });
    next(lead);
    expect(last()).toMatchObject({ songId: 'row-4', order: ['row-1', 'row-2', 'row-4', 'row-5'] });
    expect(last()).not.toHaveProperty('removed');
    next(lead);
    expect(last()).toMatchObject({ songId: 'row-5', order: null });
  });

  it('Previous starts from its old place too', () => {
    const { lead, sax, both } = band();
    both({ songs: without('row-3') });
    next(lead, -1);
    expect([at(lead), at(sax)]).toEqual(['row-2', 'row-2']);
  });

  it('an earlier song removed after it: nobody jumps ahead', () => {
    const { lead, sax, both } = band();
    both({ songs: without('row-3') });
    both({ songs: without('row-3', 'row-1') });
    expect([at(lead), at(sax)]).toEqual(['row-3', 'row-3']);
    next(lead);
    both({ songs: without('row-3', 'row-1', 'row-2') });
    expect([at(lead), at(sax)]).toEqual(['row-4', 'row-4']);
  });

  it('two in a row: the one on screen, then the one after it', () => {
    const { lead, sax, both } = band(1);
    both({ songs: without('row-2') });
    both({ songs: without('row-2', 'row-3') });
    expect([at(lead), at(sax)]).toEqual(['row-2', 'row-2']);
    next(lead);
    expect([at(lead), at(sax)]).toEqual(['row-4', 'row-4']);
    both({ songs: without('row-2', 'row-3', 'row-4') });
    expect([at(lead), at(sax)]).toEqual(['row-4', 'row-4']);
    next(lead);
    expect([at(lead), at(sax)]).toEqual(['row-5', 'row-5']);
  });

  it('the last song: Previous goes to the one before it', () => {
    const { lead, sax, both } = band(4);
    both({ songs: without('row-5') });
    expect([at(lead), at(sax)]).toEqual(['row-5', 'row-5']);
    next(lead, -1);
    expect([at(lead), at(sax)]).toEqual(['row-4', 'row-4']);
  });

  it('the only song, or the whole setlist emptied: it stays; a song added later is the next', () => {
    const { lead, sax, both } = band();
    both({ songs: [] });
    expect([at(lead), at(sax)]).toEqual(['row-3', 'row-3']);
    expect(ids(lead)).toEqual(['row-3']);
    both({ songs: [{ id: 'row-9', songId: 'song-9', title: 'Encore' }] });
    expect([at(lead), at(sax)]).toEqual(['row-3', 'row-3']);
    act(() => lead.result.current.select(ids(lead).indexOf('row-9')));
    expect([at(lead), at(sax)]).toEqual(['row-9', 'row-9']);
  });

  it('the first song, nobody moved yet: the same', () => {
    const lead = phone('Maya Chen', true);
    const sax = phone('Leo Park', false);
    wait(6_000);
    for (const p of [lead, sax]) p.set({ songs: without('row-1') });
    expect([at(lead), at(sax)]).toEqual(['row-1', 'row-1']);
    next(lead);
    expect([at(lead), at(sax)]).toEqual(['row-2', 'row-2']);
  });

  it('a count or a Play on it still works, and reaches the band', () => {
    const { lead, sax, both } = band();
    both({ songs: without('row-3') });
    play(lead, 'row-3');
    expect(sax.result.current.playhead.state).toMatchObject({ on: true, songId: 'row-3' });
    expect([at(lead), at(sax)]).toEqual(['row-3', 'row-3']);
    act(() => lead.result.current.playhead.set(stopPlayhead(lead.result.current.playhead.state!)));
    expect([at(lead), at(sax)]).toEqual(['row-3', 'row-3']);
  });

  it('a follower who joins meanwhile gets the band’s song, its words read from the repertoire', async () => {
    const { lead } = band();
    lead.set({ songs: without('row-3') });
    const readRemoved = vi.fn(async (row: { id: string; songId: string }) => ({ ...SONGS[2], id: row.id, lyrics: 'Down by the river' }));
    const late = phone('Ana Ruiz', false, { songs: without('row-3'), readRemoved });
    expect(at(late)).toBe('row-3');
    expect(late.result.current.songs[late.result.current.index]).toMatchObject({ title: 'First Light', artist: 'Removed from the setlist' });
    expect(ids(late)).toEqual(['row-1', 'row-2', 'row-3', 'row-4', 'row-5']);
    await act(async () => {});
    expect(readRemoved).toHaveBeenCalledWith(expect.objectContaining({ id: 'row-3', songId: 'song-3' }));
    expect(late.result.current.songs[late.result.current.index].lyrics).toBe('Down by the river');
    next(lead);
    expect(at(late)).toBe('row-4');
    expect(ids(late)).toEqual(['row-1', 'row-2', 'row-4', 'row-5']);
  });

  it('a follower on their own: their song stays too, and Follow brings back the band’s', () => {
    const { lead, sax, both } = band();
    next(sax);
    act(() => sax.result.current.stayHere());
    both({ songs: without('row-4') });
    expect([at(lead), at(sax)]).toEqual(['row-3', 'row-4']);
    expect(lead.result.current.removed).toBeNull();
    both({ songs: without('row-4', 'row-3') });
    act(() => sax.result.current.setFollowing(true));
    expect([at(lead), at(sax)]).toEqual(['row-3', 'row-3']);
    expect(ids(sax)).toEqual(['row-1', 'row-2', 'row-3', 'row-5']);
  });

  it('a song played off the setlist, its row still on the way, is left alone', () => {
    const { lead, sax, both } = band(1);
    act(() => lead.result.current.jumpTo('row-9', ['row-1', 'row-2', 'row-9', 'row-3', 'row-4', 'row-5']));
    expect([at(lead), at(sax)]).toEqual(['row-2', 'row-2']);
    expect(lead.result.current.removed).toBeNull();
    both({ songs: [...SONGS.slice(0, 2), { id: 'row-9', songId: 'song-9', title: 'Encore' }, ...SONGS.slice(2)] });
    expect([at(lead), at(sax)]).toEqual(['row-9', 'row-9']);
  });

  it('an order moved tonight doesn’t hold back later changes once a song of it is removed', () => {
    const { lead, sax } = band(0);
    act(() => lead.result.current.move(4, 1));
    sax.set({ songs: [SONGS[0], SONGS[4], SONGS[1], SONGS[3]] });
    sax.set({ songs: [SONGS[0], SONGS[1], SONGS[4], SONGS[3]] });
    expect(ids(sax)).toEqual(['row-1', 'row-2', 'row-5', 'row-4']);
  });

  it('a setlist that couldn’t be read removes nothing: the song stays, and nothing is said', () => {
    const { lead } = band();
    lead.set({ songs: [], unread: true });
    expect(at(lead)).toBe('row-3');
    expect(lead.result.current.removed).toBeNull();
    expect(lead.result.current.songs[0].artist).toBe('The Harbor Lights');
    lead.set({ songs: SONGS, unread: false });
    expect(at(lead)).toBe('row-3');
    expect(ids(lead)).toHaveLength(5);
  });

  it('Live closed and opened again: the setlist as it is, on the song after it', () => {
    const { lead } = band();
    lead.set({ songs: without('row-3') });
    lead.set({ open: false });
    lead.set({ open: true });
    expect(ids(lead)).toEqual(['row-1', 'row-2', 'row-4', 'row-5']);
  });
});
