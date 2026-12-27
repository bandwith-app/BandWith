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
/** What went over Bluetooth on the row of a song: playheads and counts. */
const bleLive: unknown[] = [];
const bleLeading = { ...bleStub, publishLive: (_e: string, s: unknown) => bleLive.push(s), publish: (s: { songId?: string | null; from: string }) => bleServed.push({ songId: s.songId, from: s.from }) };
vi.mock('../useStageBle', () => ({ useStageBle: (o: { isLeader: boolean }) => (o.isLeader ? bleLeading : bleStub) }));

// Each phone's account name, read once when the phone opens Live (C-4).
let nextName = 'Maya Chen';
vi.mock('@/lib/AuthContext', () => ({
  useOptionalAuth: () => {
    const name = React.useRef(nextName);
    return { profile: { full_name: name.current } };
  },
}));

const saves = vi.hoisted(() => ({ rows: [] as { id: string; set_number: number }[][], error: null as unknown }));
vi.mock('@/lib/services/songs', async (o) => ({
  ...(await o<object>()),
  saveStageOrder: async (_list: string, rows: { id: string; set_number: number }[]) => {
    saves.rows.push(rows);
    return { data: null, error: saves.error };
  },
}));
const pushes = vi.hoisted(() => ({ n: 0 }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: async () => void (pushes.n += 1), diffSetlist: () => null }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'user-1' }));

import { useStageLive } from '../useStageLive';
import { startPlayhead, stopPlayhead } from '@/lib/playhead';
import { startCountIn } from '@/lib/countIn';
import { meterOf } from '@/lib/meter';

// The current song is taken out of the setlist by someone else, mid-show (review of Live, Dec 26): the
// next one showed with no word, the deleted row stayed "current" inside, and removing an earlier song
// later jumped one song ahead. Nothing that comes or goes moves what is being read: the song stays, on
// every phone, until the leader moves on.
// Made-up set for a Hoboken bar gig.
type Row = { id: string; songId: string; title: string; artist?: string; lyrics?: string; setNumber?: number };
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
  bleLive.length = 0;
  saves.rows.length = 0;
  saves.error = null;
  pushes.n = 0;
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

// Removed by mistake and added again: the database gives it a new row (second read of the above, Dec 26).
describe('…and put back while the band is still on it', () => {
  const BACK: Row = { ...SONGS[2], id: 'row-9' };
  /** Added again it goes last; the person who added it may have moved it to its old place. */
  const last = [...without('row-3'), BACK];
  const inPlace = [SONGS[0], SONGS[1], BACK, SONGS[3], SONGS[4]];

  it.each([['last', last], ['in its old place', inPlace]] as const)('%s: everyone is on its new row where it was, nothing says Removed, and Next is the song that came after', (_, songs) => {
    const { lead, sax, both } = band();
    both({ songs: without('row-3') });
    both({ songs: [...songs] });
    for (const p of [lead, sax]) {
      expect(at(p)).toBe('row-9');
      expect(p.result.current.removed).toBeNull();
      expect(p.result.current.songs[p.result.current.index]).toMatchObject({ title: 'First Light', artist: 'The Harbor Lights' });
      expect(ids(p)).toEqual(inPlace.map((s) => s.id));
      // The screen keeps its place by it.
      expect(p.result.current.rowKey('row-9')).toBe('row-3');
    }
    expect(states[states.length - 1]).toMatchObject({ songId: 'row-9', back: 'row-3' });
    expect(states[states.length - 1]).not.toHaveProperty('removed');
    next(lead);
    expect([at(lead), at(sax)]).toEqual(['row-4', 'row-4']);
  });

  /** The songs in two sets, the one taken out in the first; adding puts it at the end of the second. */
  const inSets = (rows: Row[]) => rows.map((r) => ({ ...r, setNumber: ['row-1', 'row-2', 'row-3'].includes(r.id) ? 1 : 2 }));

  it('its old place is saved too, in its old set, and nobody is told; another phone saves nothing', async () => {
    const { both, lead, sax } = band();
    both({ songs: inSets(SONGS) });
    both({ songs: inSets(without('row-3')) });
    both({ songs: inSets(last) });
    expect(lead.result.current.songs.map((s) => s.setNumber)).toEqual([1, 1, 1, 2, 2]);
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows.map((rows) => rows.map((r) => [r.id, r.set_number]))).toEqual([[['row-1', 1], ['row-2', 1], ['row-9', 1], ['row-4', 2], ['row-5', 2]]]);
    expect(pushes.n).toBe(0);
    expect(lead.result.current.saveState).toBe('idle');
    // Read again as saved, then changed by someone else: theirs.
    both({ songs: inSets(inPlace) });
    const theirs = [SONGS[1], SONGS[0], BACK, SONGS[3], SONGS[4]];
    both({ songs: theirs });
    expect([ids(lead), ids(sax)]).toEqual([theirs.map((s) => s.id), theirs.map((s) => s.id)]);
  });

  it('moved by hand meanwhile by whoever put it back: their order, on every phone, and nothing is saved over it', async () => {
    const { both, lead, sax } = band();
    both({ songs: without('row-3') });
    both({ songs: last });
    wait(5_000);
    const theirs = [SONGS[0], SONGS[1], SONGS[3], BACK, SONGS[4]];
    lead.set({ songs: theirs });
    wait(100);
    sax.set({ songs: theirs });
    expect([ids(lead), ids(sax)]).toEqual([theirs.map((s) => s.id), theirs.map((s) => s.id)]);
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows).toEqual([]);
    expect([at(lead), at(sax)]).toEqual(['row-9', 'row-9']);
    next(lead);
    expect(at(sax)).toBe('row-5');
  });

  it('its old place given back by hand, then the setlist changed again: nothing is saved over it', async () => {
    const { both, lead } = band();
    both({ songs: without('row-3') });
    both({ songs: last });
    wait(4_000);
    both({ songs: inPlace });
    wait(4_000);
    const theirs = [BACK, SONGS[0], SONGS[1], SONGS[3], SONGS[4]];
    both({ songs: theirs });
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows).toEqual([]);
    expect(ids(lead)).toEqual(theirs.map((s) => s.id));
  });

  it('…changed while the leader is on another removed song, or removed again for good: nothing either', async () => {
    const { both, lead } = band();
    both({ songs: without('row-3') });
    both({ songs: last });
    next(lead);
    // Row 4, now on screen, goes; somebody moves another song.
    both({ songs: [SONGS[1], SONGS[0], SONGS[4], BACK] });
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows).toEqual([]);

    const again = band();
    again.both({ songs: without('row-3') });
    again.both({ songs: last });
    again.both({ songs: without('row-3') });
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows).toEqual([]);
  });

  it('a song added after it before the save goes last; the save refused: Live goes on as it is, with nothing said', async () => {
    const { both, lead } = band();
    both({ songs: without('row-3') });
    both({ songs: last });
    const more = [...last, { id: 'row-8', songId: 'song-8', title: 'Ferry Home', artist: 'The Harbor Lights' }];
    both({ songs: more });
    saves.error = new Error('changed');
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows.map((rows) => rows.map((r) => r.id))).toEqual([['row-1', 'row-2', 'row-9', 'row-4', 'row-5', 'row-8']]);
    expect(ids(lead)).toEqual(['row-1', 'row-2', 'row-9', 'row-4', 'row-5', 'row-8']);
    expect(lead.result.current.saveState).toBe('idle');
  });

  it('removed and put back twice before the save: still in its place, saved once with its last row', async () => {
    const { both, lead } = band();
    both({ songs: without('row-3') });
    both({ songs: last });
    both({ songs: without('row-3') });
    both({ songs: [...without('row-3'), { ...BACK, id: 'row-10' }] });
    expect(ids(lead)).toEqual(['row-1', 'row-2', 'row-10', 'row-4', 'row-5']);
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows.map((rows) => rows.map((r) => r.id))).toEqual([['row-1', 'row-2', 'row-10', 'row-4', 'row-5']]);
  });

  it('put back, then another song moved by hand before the save: every set keeps its number of songs', async () => {
    const { both, lead } = band();
    both({ songs: inSets(SONGS) });
    both({ songs: inSets(without('row-3')) });
    both({ songs: inSets(last) });
    wait(3_000);
    act(() => lead.result.current.move(0, 1));
    expect(lead.result.current.songs.map((s) => [s.id, s.setNumber])).toEqual([['row-2', 1], ['row-1', 1], ['row-9', 1], ['row-4', 2], ['row-5', 2]]);
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows.map((rows) => rows.map((r) => [r.id, r.set_number]))).toEqual([[['row-2', 1], ['row-1', 1], ['row-9', 1], ['row-4', 2], ['row-5', 2]]]);
    // Saved and read again, the song taken to the second set by someone else: a move after that goes by the setlist as it is.
    const now = [SONGS[1], SONGS[0], SONGS[3], BACK, SONGS[4]].map((s, i) => ({ ...s, setNumber: i < 2 ? 1 : 2 }));
    both({ songs: now });
    saves.rows.length = 0;
    const at0 = lead.result.current.songs.findIndex((s) => s.id === 'row-2');
    act(() => lead.result.current.move(at0, at0 + 1));
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows).toHaveLength(1);
    expect(saves.rows[0].map((r) => r.set_number)).toEqual([1, 1, 2, 2, 2]);
  });

  it('put back, then moved to the end by hand: it stays in the second set, also after the next move', async () => {
    const { both, lead } = band();
    both({ songs: inSets(SONGS) });
    both({ songs: inSets(without('row-3')) });
    both({ songs: inSets(last) });
    act(() => lead.result.current.move(2, 4));
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    // Three songs were in the first set, and three are.
    expect(saves.rows.map((rows) => rows.map((r) => [r.id, r.set_number]))).toEqual([[['row-1', 1], ['row-2', 1], ['row-4', 1], ['row-5', 2], ['row-9', 2]]]);
    both({ songs: [SONGS[0], SONGS[1], SONGS[3], SONGS[4], BACK].map((s, i) => ({ ...s, setNumber: i < 3 ? 1 : 2 })) });
    saves.rows.length = 0;
    act(() => lead.result.current.move(0, 1));
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows.map((rows) => rows.map((r) => [r.id, r.set_number]))).toEqual([[['row-2', 1], ['row-1', 1], ['row-4', 1], ['row-5', 2], ['row-9', 2]]]);
  });

  it('two songs put back one after the other, from two sets: both in their places, each in its own set, saved together', async () => {
    const { both, lead, sax } = band();
    const B4: Row = { ...SONGS[3], id: 'row-11' };
    both({ songs: inSets(SONGS) });
    both({ songs: inSets(without('row-3')) });
    both({ songs: inSets(last) });
    next(lead);
    expect(at(lead)).toBe('row-4');
    const no4 = last.filter((s) => s.id !== 'row-4');
    both({ songs: inSets(no4) });
    both({ songs: inSets([...no4, B4]).map((s) => (s.id === 'row-11' ? { ...s, setNumber: 3 } : s)) });
    const want = ['row-1', 'row-2', 'row-9', 'row-11', 'row-5'];
    expect([ids(lead), ids(sax)]).toEqual([want, want]);
    expect(lead.result.current.songs.map((s) => s.setNumber)).toEqual([1, 1, 1, 2, 2]);
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows.map((rows) => rows.map((r) => [r.id, r.set_number]))).toEqual([[['row-1', 1], ['row-2', 1], ['row-9', 1], ['row-11', 2], ['row-5', 2]]]);
    next(lead);
    expect([at(lead), at(sax)]).toEqual(['row-5', 'row-5']);
  });

  it('two put back, the second gone again when the time comes: the first is saved in its place', async () => {
    const { both, lead } = band();
    both({ songs: without('row-3') });
    both({ songs: last });
    next(lead);
    const no4 = last.filter((s) => s.id !== 'row-4');
    both({ songs: no4 });
    both({ songs: [...no4, { ...SONGS[3], id: 'row-11' }] });
    both({ songs: no4 });
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows.map((rows) => rows.map((r) => r.id))).toEqual([['row-1', 'row-2', 'row-9', 'row-5']]);
  });

  it('removed twice, still out when the time comes, then put back: its place is saved then', async () => {
    const { both, lead } = band();
    both({ songs: without('row-3') });
    both({ songs: last });
    both({ songs: without('row-3') });
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows).toEqual([]);
    both({ songs: [...without('row-3'), { ...BACK, id: 'row-10' }] });
    expect(ids(lead)).toEqual(['row-1', 'row-2', 'row-10', 'row-4', 'row-5']);
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(saves.rows.map((rows) => rows.map((r) => r.id))).toEqual([['row-1', 'row-2', 'row-10', 'row-4', 'row-5']]);
  });

  // A phone that follows over Bluetooth has no new row: a playhead on it stopped its light.
  it('the running song isn’t said again over Bluetooth on the new row', () => {
    const { both, lead } = band();
    play(lead, 'row-3');
    both({ songs: without('row-3') });
    bleLive.length = 0;
    both({ songs: last });
    expect(bleLive).toEqual([]);
    expect(lead.result.current.playhead.state).toMatchObject({ on: true, songId: 'row-9' });
  });

  it('seen only once it is back (one save, or the first read missed): the word never shows', () => {
    const { lead, sax, both } = band();
    const said: unknown[] = [];
    states.length = 0;
    both({ songs: inPlace });
    said.push(...states.filter((s) => s.removed));
    expect(said).toEqual([]);
    expect([at(lead), at(sax)]).toEqual(['row-9', 'row-9']);
    expect(ids(lead)).toEqual(['row-1', 'row-2', 'row-9', 'row-4', 'row-5']);
  });

  it('the leader’s phone reads it first: a follower stays on the song until its own setlist has it', () => {
    const { lead, sax, both } = band();
    both({ songs: without('row-3') });
    lead.set({ songs: inPlace });
    expect(at(lead)).toBe('row-9');
    expect(at(sax)).toBe('row-3');
    expect(sax.result.current.songs[sax.result.current.index].title).toBe('First Light');
    sax.set({ songs: inPlace });
    expect(at(sax)).toBe('row-9');
    expect(ids(sax)).toEqual(ids(lead));
    expect(sax.result.current.removed).toBeNull();
  });

  it('a follower’s phone reads it first: what the leader still says of the old row is the new one', () => {
    const { lead, sax, both } = band();
    both({ songs: without('row-3') });
    sax.set({ songs: inPlace });
    expect(at(sax)).toBe('row-9');
    play(lead, 'row-3');
    expect(at(sax)).toBe('row-9');
    expect(sax.result.current.playhead.state).toMatchObject({ on: true, songId: 'row-9' });
    expect(sax.result.current.removed).toBeNull();
    lead.set({ songs: inPlace });
    expect([at(lead), at(sax)]).toEqual(['row-9', 'row-9']);
  });

  it('an encore of it already in the setlist is another place in the set: nobody jumps there', () => {
    const encore: Row = { ...SONGS[2], id: 'row-6' };
    const set = [...SONGS, encore];
    const lead = phone('Maya Chen', true, { songs: set });
    const sax = phone('Leo Park', false, { songs: set });
    act(() => lead.result.current.select(2));
    wait(6_000);
    const both = (songs: Row[]) => [lead, sax].forEach((p) => p.set({ songs }));
    both(set.filter((s) => s.id !== 'row-3'));
    expect([at(lead), at(sax)]).toEqual(['row-3', 'row-3']);
    expect(lead.result.current.removed).toBe('First Light');
    // Put back: the row that is new, not the encore.
    both([...without('row-3'), encore, BACK]);
    expect([at(lead), at(sax)]).toEqual(['row-9', 'row-9']);
    expect(lead.result.current.removed).toBeNull();
  });

  it('what plays goes on, on the new row, from the same beat; a count too', () => {
    const { lead, sax, both } = band();
    both({ songs: without('row-3') });
    play(lead, 'row-3');
    const now = performance.timeOrigin + performance.now();
    act(() => lead.result.current.countIn.set(startCountIn({ from: lead.result.current.clientId, songId: 'row-3', bpm: 120, meter: meterOf('4/4'), now })));
    const before = [lead, sax].map((p) => p.result.current.playhead.state!);
    expect(lead.result.current.countIn.state).toMatchObject({ on: true, songId: 'row-3' });
    expect(sax.result.current.countIn.state).toMatchObject({ on: true, songId: 'row-3' });
    both({ songs: inPlace });
    [lead, sax].forEach((p, i) => {
      const { seq: _s, songId: _r, ...was } = before[i];
      expect(p.result.current.playhead.state).toMatchObject({ ...was, songId: 'row-9' });
      expect(p.result.current.countIn.state).toMatchObject({ on: true, songId: 'row-9', startAt: now + 1_500 });
    });
  });

  it('who joins after finds it in the setlist', () => {
    const { both } = band();
    both({ songs: without('row-3') });
    both({ songs: inPlace });
    const late = phone('Ana Ruiz', false, { songs: inPlace });
    expect(at(late)).toBe('row-9');
    expect(late.result.current.removed).toBeNull();
    expect(ids(late)).toEqual(inPlace.map((s) => s.id));
  });

  it('a follower on another song meanwhile: Follow brings it to the new row', () => {
    const { lead, sax, both } = band();
    next(sax);
    act(() => sax.result.current.stayHere());
    both({ songs: without('row-3') });
    both({ songs: inPlace });
    expect([at(lead), at(sax)]).toEqual(['row-9', 'row-4']);
    act(() => sax.result.current.setFollowing(true));
    expect(at(sax)).toBe('row-9');
    expect(sax.result.current.removed).toBeNull();
  });

  it('removed and put back twice', () => {
    const { lead, sax, both } = band();
    both({ songs: without('row-3') });
    both({ songs: inPlace });
    both({ songs: without('row-3') });
    expect([at(lead), at(sax)]).toEqual(['row-9', 'row-9']);
    expect(sax.result.current.removed).toBe('First Light');
    both({ songs: [...without('row-3'), { ...BACK, id: 'row-10' }] });
    expect([at(lead), at(sax)]).toEqual(['row-10', 'row-10']);
    expect(sax.result.current.removed).toBeNull();
    expect(lead.result.current.rowKey('row-10')).toBe('row-3');
  });
});
