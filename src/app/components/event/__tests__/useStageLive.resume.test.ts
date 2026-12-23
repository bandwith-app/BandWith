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

import { useStageLive, RESUME_EVENT } from '../useStageLive';
import { nextSeq } from '@/lib/stageLive';
import { startPlayhead, stopPlayhead } from '@/lib/playhead';

// Daily use trial, Dec 22 (S2): the leader closed Live at song 3, opened it again and
// was at song 1, still leading; the next Next took the band to song 2.
// Made-up set for a Hoboken bar gig.
const SONGS = ['1', '2', '3', '4', '5'].map((n) => ({ id: `row-${n}`, songId: `song-${n}` }));
const night = { id: 'gig-1:2026-12-22' };
type Props = { isLeader?: boolean; open: boolean; songs: typeof SONGS; setlistId: string; resume: { id: string; start?: number | null } };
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
  told.length = 0;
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

  it('a follower who has a song already, an older one, is not moved', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    act(() => maya.result.current.select(1));
    expect(lee.result.current.index).toBe(1);
    // Lee's phone loses the signal: the band goes on to song 4 without it.
    const lost = phones.filter((p) => p.key === lee.result.current.clientId);
    lost.forEach((p) => phones.splice(phones.indexOf(p), 1));
    act(() => maya.result.current.select(3));
    maya.unmount();
    phones.push(...lost);
    phone('Maya Chen');
    wait(6_000);
    expect(sent).toContain(RESUME_EVENT);
    expect(lee.result.current.index).toBe(1);
  });

  it('a follower back at their own place is not moved', () => {
    const lee = phone('Lee Park', false);
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(1));
    lee.unmount();
    const older = localStorage.getItem('bw-stage-place')!;
    wait(1_000);
    act(() => maya.result.current.select(3));
    maya.unmount();
    const newer = localStorage.getItem('bw-stage-place')!;
    localStorage.setItem('bw-stage-place', older);
    const back = phone('Lee Park', false);
    wait(3_000);
    expect(back.result.current.index).toBe(1);
    localStorage.setItem('bw-stage-place', newer);
    phone('Maya Chen');
    wait(6_000);
    expect(sent).toContain(RESUME_EVENT);
    expect(back.result.current.index).toBe(1);
    // Never "Leader hasn't started yet": the band is on, on another song, one tap away.
    expect(back.result.current.leaderSeen).toBe(true);
    expect(back.result.current.resumed).toBe(true);
    expect(back.result.current.leaderElsewhere).toBe(true);
    act(() => back.result.current.startOver());
    expect(back.result.current.index).toBe(3);
    expect(back.result.current.resumed).toBe(false);
    expect(back.result.current.leaderElsewhere).toBe(false);
    expect(back.result.current.following).toBe(true);
  });

  /** Lee back alone on `own` (an index), then Maya reopens on song 4. */
  const backBeforeMaya = (own: number) => {
    const lee = phone('Lee Park', false);
    act(() => lee.result.current.select(own));
    lee.unmount();
    const kept = localStorage.getItem('bw-stage-place')!;
    localStorage.clear();
    wait(1_000);
    const first = phone('Maya Chen');
    act(() => first.result.current.select(3));
    first.unmount();
    const mayas = localStorage.getItem('bw-stage-place')!;
    localStorage.setItem('bw-stage-place', kept);
    const back = phone('Lee Park', false);
    wait(3_000);
    localStorage.setItem('bw-stage-place', mayas);
    const maya = phone('Maya Chen');
    wait(3_000);
    expect(back.result.current.index).toBe(own);
    return { back, maya };
  };

  it('back on the first song, the leader on another: told too', () => {
    const { back } = backBeforeMaya(0);
    expect(back.result.current.resumed).toBe(true);
    expect(back.result.current.leaderElsewhere).toBe(true);
  });

  it('Follow leader follows, even with Follow turned off before', () => {
    const { back, maya } = backBeforeMaya(1);
    act(() => back.result.current.setFollowing(false));
    act(() => back.result.current.startOver());
    expect(back.result.current.index).toBe(3);
    expect(back.result.current.following).toBe(true);
    act(() => maya.result.current.go(1));
    expect(back.result.current.index).toBe(4);
  });

  it('that leader closes and opens again, twice: still the way to their song', () => {
    const { back, maya } = backBeforeMaya(1);
    for (let i = 0; i < 2; i++) {
      maya.rerender(props({ open: false }));
      maya.rerender(props());
      wait(3_000);
      expect(maya.result.current.index).toBe(3);
      expect(back.result.current.leaderElsewhere).toBe(true);
    }
    act(() => back.result.current.startOver());
    expect(back.result.current.index).toBe(3);
  });

  it('that leader left, another one is on the first song: the top, not the song of who left', () => {
    const { back, maya } = backBeforeMaya(1);
    maya.unmount();
    localStorage.clear();
    phone('Sam Ortiz');
    wait(3_000);
    expect(back.result.current.resumed).toBe(true);
    expect(back.result.current.leaderElsewhere).toBe(false);
    act(() => back.result.current.startOver());
    expect(back.result.current.index).toBe(0);
  });

  it('two admins reopen: only the one leading tells its place', () => {
    const first = phone('Maya Chen');
    act(() => first.result.current.select(2));
    first.unmount();
    const maya = phone('Maya Chen');
    const mayaKey = lastKey;
    wait(3_000);
    const sam = phone('Sam Ortiz');
    wait(6_000);
    phone('Lee Park', false);
    wait(3_000);
    expect(told.length).toBeGreaterThan(0);
    expect(new Set(told)).toEqual(new Set([mayaKey]));
    // The one who was here first closes Live: Sam is the only leader left.
    told.length = 0;
    maya.unmount();
    expect(told).toHaveLength(1);
    expect(sam.result.current.index).toBe(2);
  });

  it('a leader back from a lost signal, another having told meanwhile: the newer place counts, one tells', () => {
    const first = phone('Maya Chen');
    act(() => first.result.current.select(1));
    first.unmount();
    const older = localStorage.getItem('bw-stage-place')!;
    wait(1_000);
    const second = phone('Sam Ortiz');
    act(() => second.result.current.select(3));
    second.unmount();
    const newer = localStorage.getItem('bw-stage-place')!;
    // Each opens while the other can't be heard: both think they were first.
    localStorage.setItem('bw-stage-place', older);
    phone('Maya Chen');
    const away = phones.splice(0);
    localStorage.setItem('bw-stage-place', newer);
    phone('Sam Ortiz');
    const samKey = lastKey;
    wait(1_900);
    phones.push(...away);
    wait(6_000);
    told.length = 0;
    localStorage.clear();
    const lee = phone('Lee Park', false);
    wait(3_000);
    expect(new Set(told)).toEqual(new Set([samKey]));
    expect(lee.result.current.index).toBe(3);
  });

  it('a member back before the leader, who is on the first song and silent: the way to the top stays', () => {
    const lee = phone('Lee Park', false);
    act(() => lee.result.current.select(4));
    lee.unmount();
    const back = phone('Lee Park', false);
    wait(3_000);
    expect(back.result.current.index).toBe(4);
    localStorage.clear();
    const sam = phone('Sam Ortiz');
    wait(6_000);
    expect(back.result.current.leaderHere).toBe(true);
    expect(back.result.current.resumed).toBe(true);
    act(() => back.result.current.startOver());
    expect(back.result.current.index).toBe(sam.result.current.index);
    act(() => sam.result.current.go(1));
    expect(back.result.current.index).toBe(1);
    expect(back.result.current.resumed).toBe(false);
  });

  it('made stage manager while reading on their own: the place is the song they lead', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(1));
    const lee = phone('Lee Park', false);
    wait(1_000);
    act(() => maya.result.current.select(2));
    act(() => lee.result.current.setFollowing(false));
    maya.unmount();
    lee.rerender(props({ isLeader: true }));
    act(() => lee.result.current.select(4));
    lee.unmount();
    expect(phone('Lee Park').result.current.index).toBe(4);
  });

  it('an admin on standby: Follow goes to the song the leader came back on', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(1));
    const sam = phone('Sam Ortiz');
    wait(1_000);
    act(() => maya.result.current.select(1));
    expect(sam.result.current.isLeader).toBe(false);
    const lost = phones.filter((p) => p.key === sam.result.current.clientId);
    lost.forEach((p) => phones.splice(phones.indexOf(p), 1));
    act(() => maya.result.current.select(3));
    maya.unmount();
    phones.push(...lost);
    phone('Maya Chen');
    wait(6_000);
    expect(sam.result.current.index).toBe(1);
    act(() => sam.result.current.setFollowing(false));
    act(() => sam.result.current.setFollowing(true));
    expect(sam.result.current.index).toBe(3);
  });

  it('two admins reopen together: nobody says who leads, so neither tells', () => {
    const first = phone('Maya Chen');
    act(() => first.result.current.select(2));
    first.unmount();
    phone('Maya Chen');
    wait(500);
    phone('Sam Ortiz');
    wait(6_000);
    phone('Lee Park', false);
    wait(3_000);
    expect(told).toEqual([]);
  });

  it('a look at another song lasts its 8 seconds, the leader reopening Live meanwhile', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    const lee = phone('Lee Park', false);
    wait(3_000);
    expect(lee.result.current.index).toBe(2);
    act(() => lee.result.current.select(0));
    expect(lee.result.current.followMode).toBe('peeking');
    maya.rerender(props({ open: false }));
    maya.rerender(props());
    wait(7_900);
    expect(told.length).toBeGreaterThan(0);
    expect(lee.result.current.index).toBe(0);
    wait(200);
    expect(lee.result.current.index).toBe(2);
    expect(lee.result.current.following).toBe(true);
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

  it('no internet: nothing is served over Bluetooth until the leader moves', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    maya.rerender(props({ open: false }));
    bleServed.length = 0;
    maya.rerender(props());
    wait(6_000);
    expect(maya.result.current.index).toBe(2);
    expect(bleServed).toEqual([]);
    act(() => maya.result.current.go(1));
    expect(bleServed.map((s) => s.songId)).toEqual(['row-4']);
  });

  it('a member\'s own old place never shows under a leader who has not moved', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    act(() => maya.result.current.select(4));
    lee.unmount();
    maya.unmount();
    const kept = localStorage.getItem('bw-stage-place')!;
    localStorage.clear();
    const sam = phone('Sam Ortiz');
    localStorage.setItem('bw-stage-place', kept);
    const back = phone('Lee Park', false);
    wait(6_000);
    expect(sam.result.current.index).toBe(0);
    expect(back.result.current.index).toBe(0);
  });

  it('an admin reading another song on their own keeps the band\'s place, not theirs', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(0));
    const sam = phone('Sam Ortiz');
    wait(3_000);
    act(() => maya.result.current.select(1));
    act(() => sam.result.current.select(4));
    act(() => sam.result.current.setFollowing(false));
    expect(sam.result.current.index).toBe(4);
    maya.unmount();
    sam.unmount();
    expect(phone('Sam Ortiz').result.current.index).toBe(1);
  });

  it('Live open when the show starts: the song on screen counts from then', () => {
    const start = Date.now() + 20 * 60_000;
    const over = { resume: { ...night, start } };
    const maya = phone('Maya Chen', true, over);
    act(() => maya.result.current.select(2));
    wait(22 * 60_000);
    maya.unmount();
    expect(phone('Maya Chen', true, over).result.current.index).toBe(2);
  });

  it('closed before the start, opened after it: the first song', () => {
    const start = Date.now() + 20 * 60_000;
    const over = { resume: { ...night, start } };
    const maya = phone('Maya Chen', true, over);
    act(() => maya.result.current.select(2));
    maya.unmount();
    wait(22 * 60_000);
    expect(phone('Maya Chen', true, over).result.current.index).toBe(0);
  });

  it('the setlist kept on the phone still has the song, the newer one does not: the next one, told to who comes later', () => {
    const maya = phone('Maya Chen');
    act(() => maya.result.current.select(2));
    maya.unmount();
    const back = phone('Maya Chen');
    const songs = SONGS.filter((s) => s.id !== 'row-3');
    back.rerender(props({ songs }));
    expect(songs[back.result.current.index].id).toBe('row-4');
    expect(back.result.current.resumed).toBe(true);
    wait(3_000);
    localStorage.clear();
    const lee = phone('Lee Park', false, { songs });
    wait(3_000);
    expect(songs[lee.result.current.index].id).toBe('row-4');
    expect(lee.result.current.leaderSeen).toBe(true);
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
    wait(3_000);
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

// Owner, Dec 22: pause and go on from there in rehearsals (lib/playhead.ts).
describe('paused', () => {
  const play = (p: ReturnType<typeof phone>, i: number) => {
    act(() => p.result.current.select(i));
    act(() => p.result.current.playhead.set(startPlayhead({ from: 'x', songId: `row-${i + 1}`, bpm: 120, startAt: Date.now(), bar: 0 })));
  };
  const pauseIt = (p: ReturnType<typeof phone>, bar = 11) => act(() => p.result.current.playhead.set({ ...stopPlayhead(p.result.current.playhead.state!), bar, paused: true }));
  const head = (p: ReturnType<typeof phone>) => p.result.current.playhead.state;

  it('every phone knows, and one that opens Live later finds the song and the pause', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    play(maya, 2);
    pauseIt(maya);
    expect(head(lee)).toMatchObject({ on: false, paused: true, bar: 11, songId: 'row-3' });
    const dana = phone('Dana Cruz', false);
    wait(3_000);
    expect(dana.result.current.index).toBe(2);
    expect(head(dana)).toMatchObject({ paused: true, bar: 11 });
  });

  it('a member who closes and opens Live again finds the same', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    play(maya, 2);
    pauseIt(maya);
    lee.rerender(props({ isLeader: false, open: false }));
    lee.rerender(props({ isLeader: false }));
    wait(3_000);
    expect(lee.result.current.index).toBe(2);
    expect(head(lee)).toMatchObject({ paused: true, bar: 11 });
  });

  it('back from a look at another song: the paused one', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    play(maya, 2);
    pauseIt(maya);
    act(() => lee.result.current.select(0));
    wait(8_200);
    expect(lee.result.current.index).toBe(2);
    expect(head(lee)?.paused).toBe(true);
  });

  it('the leader goes to another song: forgotten, also on coming back', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    play(maya, 2);
    pauseIt(maya);
    act(() => maya.result.current.go(1));
    act(() => maya.result.current.go(-1));
    for (const p of [maya, lee]) {
      expect(p.result.current.index).toBe(2);
      expect(head(p)?.paused).toBeUndefined();
      expect(head(p)?.on).toBe(false);
    }
  });

  it('the leader closes Live: forgotten; opened again it is on the song, not paused', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    play(maya, 2);
    pauseIt(maya);
    maya.rerender(props({ open: false }));
    expect(head(lee)?.paused).toBeUndefined();
    maya.rerender(props());
    wait(3_000);
    expect(maya.result.current.index).toBe(2);
    expect(head(maya)?.paused).toBeUndefined();
  });

  it('another admin takes the lead: still paused, theirs to resume, and told to who comes later', () => {
    const maya = phone('Maya Chen');
    play(maya, 2);
    pauseIt(maya);
    const sam = phone('Sam Ortiz');
    wait(3_000);
    expect(sam.result.current.isLeader).toBe(false);
    act(() => sam.result.current.takeLead());
    wait(500);
    expect(sam.result.current.isLeader).toBe(true);
    expect(head(sam)).toMatchObject({ paused: true, bar: 11 });
    expect(sam.result.current.playhead.mine).toBe(true);
    // Maya, no longer leading, closes Live: the pause is Sam's now.
    maya.rerender(props({ open: false }));
    expect(head(sam)?.paused).toBe(true);
    const lee = phone('Lee Park', false);
    wait(3_000);
    expect(head(lee)).toMatchObject({ paused: true, bar: 11 });
  });

  it('the leader’s phone died while paused, another admin takes the lead: theirs to resume, for everyone', () => {
    const maya = phone('Maya Chen');
    // Already in Live as the pause comes: it is Maya's on their phone.
    const sam = phone('Sam Ortiz');
    const lee = phone('Lee Park', false);
    wait(3_000);
    play(maya, 2);
    pauseIt(maya);
    wait(1_000);
    expect(head(sam)).toMatchObject({ paused: true, bar: 11, from: maya.result.current.clientId });
    // No goodbye: only its presence goes.
    const dead = maya.result.current.clientId;
    act(() => {
      for (const p of phones)
        if (p.key !== dead) p.handlers.filter((h) => h.type === 'presence' && h.event === 'leave').forEach((h) => h.cb({ key: dead, currentPresences: [] }));
      for (let i = phones.length - 1; i >= 0; i--) if (phones[i].key === dead) phones.splice(i, 1);
    });
    wait(3_000);
    act(() => sam.result.current.takeLead());
    wait(500);
    expect(sam.result.current.isLeader).toBe(true);
    for (const p of [sam, lee]) expect(head(p)).toMatchObject({ paused: true, bar: 11, songId: 'row-3', from: sam.result.current.clientId });
  });

  it('another admin takes the lead from another song: forgotten, also on coming back', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    play(maya, 2);
    pauseIt(maya);
    const sam = phone('Sam Ortiz');
    wait(3_000);
    act(() => sam.result.current.select(0));
    act(() => sam.result.current.takeLead());
    wait(500);
    expect(sam.result.current.index).toBe(0);
    act(() => sam.result.current.go(2));
    wait(500);
    for (const p of [sam, lee]) {
      expect(p.result.current.index).toBe(2);
      expect(head(p)?.paused).toBeUndefined();
    }
  });

  for (const [name, behind] of [['same clock', 0], ['clock 3 s behind', 3_000]] as const)
    it(`an older app’s leader changes song 1 s after the pause, ${name}: forgotten`, () => {
      // An event of its own: the counters of the tests before are ahead of this clock.
      const own = { eventId: `gig-old-${behind}` } as Partial<Props>;
      const maya = phone('Maya Chen', true, own);
      const lee = phone('Lee Park', false, own);
      play(maya, 2);
      wait(20_000);
      pauseIt(maya);
      wait(1_000);
      const seq = nextSeq(0, Date.now() - behind);
      act(() => phones.filter((p) => p.key !== maya.result.current.clientId).forEach((p) => p.handlers.filter((h) => h.event === 'state').forEach((h) => h.cb({ payload: { seq, from: 'old-admin', songId: 'row-1', order: null, skipped: [] } }))));
      wait(500);
      expect(lee.result.current.index).toBe(0);
      expect(head(lee)?.paused).toBeUndefined();
    });

  it('the leader reorders and strikes songs while paused: still paused', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    play(maya, 2);
    pauseIt(maya);
    wait(1_000);
    act(() => maya.result.current.toggleSkip(4));
    wait(500);
    act(() => maya.result.current.move(3, 0));
    wait(1_500);
    for (const p of [maya, lee]) expect(head(p)).toMatchObject({ paused: true, bar: 11 });
  });

  it('a leader on an older app goes to another song (it stops only what plays): forgotten', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    play(maya, 2);
    pauseIt(maya);
    const move = (songId: string, ahead: number) =>
      act(() => phones.filter((p) => p.key !== maya.result.current.clientId).forEach((p) => p.handlers.filter((h) => h.event === 'state').forEach((h) => h.cb({ payload: { seq: Date.now() + ahead, from: maya.result.current.clientId, songId, order: null, skipped: [] } }))));
    move('row-1', 1_000);
    move('row-3', 2_000);
    expect(lee.result.current.index).toBe(2);
    expect(head(lee)?.paused).toBeUndefined();
  });

  it('the leader’s phone dies while paused and opens Live again: nobody is left on Paused', () => {
    const maya = phone('Maya Chen');
    const lee = phone('Lee Park', false);
    play(maya, 2);
    pauseIt(maya);
    const dead = phones.filter((p) => (p as { name?: string }).name === 'Maya Chen' || p.key === maya.result.current.clientId);
    dead.forEach((p) => phones.splice(phones.indexOf(p), 1));
    act(() => phones.forEach((p) => p.handlers.filter((h) => h.type === 'presence' && h.event === 'leave').forEach((h) => h.cb({ key: maya.result.current.clientId, currentPresences: [] }))));
    // A moment with no signal: Paused stays.
    expect(head(lee)?.paused).toBe(true);
    const again = phone('Maya Chen');
    wait(3_000);
    expect(again.result.current.isLeader).toBe(true);
    expect(lee.result.current.index).toBe(2);
    expect(head(lee)?.paused).toBeUndefined();
  });
});
