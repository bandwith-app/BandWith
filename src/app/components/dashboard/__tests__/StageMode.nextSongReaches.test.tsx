/**
 * Final audit of 1.0.37 (Dec 23): from the stage manager's full screen, Play in sync on another song
 * stopped the one before and started the new one in the same tick, both with the same seq. The band's
 * phones drop the second: the song on their screen, no lit line, no chords, no countdown, while the
 * leader saw everything playing. Here the leader's real screen talks to a member through the real
 * messages, with the clock held still between them.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, renderHook, screen, cleanup, fireEvent, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countInStyle', () => ({
  getCountInStyle: vi.fn(async () => 'down'),
  setCountInStyle: vi.fn(async () => ({ error: null })),
}));

type Handler = { type: string; event: string; cb: (msg: unknown) => void };
type Phone = { key: string; topic: string; handlers: Handler[]; lead?: boolean };
/** The phones on the channel, and every message on it. */
const net = vi.hoisted(() => ({ phones: [] as unknown[], sent: [] as { event: string; payload: unknown }[], lastKey: '' }));
const phones = net.phones as Phone[];
vi.mock('@/lib/supabase', () => ({
  supabase: {
    // Nothing to read in these tests.
    from: () => {
      const q: unknown = new Proxy({}, { get: (_, k) => (k === 'then' ? (ok: (r: unknown) => void) => ok({ data: null, error: null }) : () => q) });
      return q;
    },
    channel: (topic: string, opts: { config: { presence?: { key: string } } }) => {
      const stage = !!opts.config.presence;
      if (opts.config.presence) net.lastKey = opts.config.presence.key;
      const phone: Phone = { key: net.lastKey, topic, handlers: [] };
      const all = net.phones as Phone[];
      all.push(phone);
      const ch = {
        on(type: string, filter: { event: string }, cb: (msg: unknown) => void) {
          phone.handlers.push({ type, event: filter.event, cb });
          return ch;
        },
        subscribe(cb: (s: string) => void) {
          cb('SUBSCRIBED');
          return ch;
        },
        track: async (meta?: { lead?: boolean }) => {
          if (!stage) return;
          phone.lead = meta?.lead === true;
          const tell = (to: Phone, from: Phone) =>
            to.handlers.filter((h) => h.type === 'presence' && h.event === 'join').forEach((h) => h.cb({ key: from.key, newPresences: [{ lead: from.lead }] }));
          for (const p of all) {
            if (p.key === phone.key || !p.handlers.some((h) => h.type === 'presence')) continue;
            tell(p, phone);
            tell(phone, p);
          }
        },
        send: async (m: { event: string; payload: unknown }) => {
          net.sent.push(m);
          for (const p of all) if (p.key !== phone.key && p.topic === topic) p.handlers.filter((h) => h.type === 'broadcast' && h.event === m.event).forEach((h) => h.cb({ payload: m.payload }));
        },
        __phone: phone,
      };
      return ch;
    },
    removeChannel: async (ch: { __phone: Phone }) => {
      const i = (net.phones as Phone[]).indexOf(ch.__phone);
      if (i >= 0) net.phones.splice(i, 1);
    },
  },
}));
const ble = vi.hoisted(() => ({ live: [] as { event: string; payload: { seq?: number; q?: number } }[] }));
vi.mock('@/app/components/event/useStageBle', () => {
  const stub = { status: 'off', publish: () => {}, publishLive: (event: string, payload: { seq?: number }) => ble.live.push({ event, payload }), burst: () => {}, clock: null };
  return { useStageBle: () => stub };
});

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountInStyles } from '../StageCountIn';
import { useStageLive } from '@/app/components/event/useStageLive';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { PLAYHEAD_EVENT, startPlayhead, type PlayheadState } from '@/lib/playhead';
import { nowMs } from '@/lib/stageClick';
import { COUNTIN_EVENT, type CountInState } from '@/lib/countIn';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-view', 'chords');
  net.phones.length = 0;
  net.sent.length = 0;
  ble.live.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  __resetCountInStyles();
});

// A made-up Brooklyn set, 4/4: the count-in is two bars.
const lyrics = '# Verse\n[C]Walking down to [F]Canal Street\n[G]The train is running [C]late\n# Chorus\n[F]Hold on\n[G]Hold on tight';
const chart = {
  v: 1 as const, source: 'ireal' as const, title: 'x', time: '4/4',
  sections: [
    { label: 'Verse', bars: ['C', 'F', 'G', 'C'].map((c) => ({ chords: [c] })) },
    { label: 'Chorus', bars: ['F', 'G', 'F', 'G'].map((c) => ({ chords: [c] })) },
  ],
};
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', bpm: 120, lyrics, chart, audio: 'sb://song-files/b/audio/1.mp3' },
  { id: 'r2', songId: 's2', title: 'Low Tide in Red Hook', key: 'C', bpm: 100, lyrics, chart, audio: 'sb://song-files/b/audio/2.mp3' },
];
const regia = {
  available: true, on: true, turnOn: vi.fn(), turnOff: vi.fn(), heldBy: null, lostTo: null, dismissLost: vi.fn(),
  readiness: { withAudio: 2, ready: 2, missing: 0, noAudio: 0 }, downloading: null, cached: new Set(), audio: {}, failed: [], retry: vi.fn(),
  nextPlayable: 1, checking: false, error: null, output: null, outputWarning: null, status: 'ready',
  positionMs: 0, durationMs: null, loadedId: null, nextIndex: 1, play: vi.fn(), toggle: vi.fn(), stop: vi.fn(), playExtra: vi.fn(), nowPlaying: null,
} as unknown as StageRegia;

type Kind = 'gig' | 'rehearsal';
const useLive = (isLeader: boolean) => useStageLive({ eventId: 'e1', setlistId: 'l1', songs, open: true, isLeader, v2: true });
function Leader({ kind, full }: { kind: Kind; full: boolean }) {
  const live = useLive(true);
  return <StageMode title="Brooklyn Bowl" dateLabel="Wed Dec 23" kind={kind} steps={[]} songs={songs} bandId="b1" live={live as unknown as StageLiveControls} regia={full ? regia : undefined} onClose={vi.fn()} />;
}
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
/** The leader's screen and a member's phone. */
const open = (kind: Kind, full = true) => {
  render(<Leader kind={kind} full={full} />);
  const member = renderHook(() => useLive(false));
  wait(3_000);
  return member.result;
};
const layer = () => within(screen.getByRole('dialog', { name: 'Stage manager' }));
/** A tap comes after the button it is meant for has shown (STRAY_MS). */
const cue = (title: string) => {
  wait(500);
  fireEvent.click(layer().getByRole('button', { name: `Cue ${title}` }));
};
const press = (name: RegExp) => {
  wait(500);
  fireEvent.click(layer().getByRole('button', { name }));
};
/** Stop is held. */
const holdStop = () => {
  fireEvent.pointerDown(layer().getByRole('button', { name: /^Stop ·/ }));
  wait(800);
};
/** Counted in and playing (two bars at 120 are 4 s). */
const playFirst = () => {
  press(/^Play in sync/);
  wait(9_000);
};
/** What a phone on 1.0.36 holds: it takes a message only if its seq is newer than the last from that phone. */
const on1036 = <S extends { seq: number }>(event: string) => net.sent.filter((m) => m.event === event).reduce<S | null>((held, m) => (held && (m.payload as S).seq <= held.seq ? held : (m.payload as S)), null);
const newerEachTime = (event: string) => {
  const seqs = net.sent.filter((m) => m.event === event).map((m) => (m.payload as { seq: number }).seq);
  expect(seqs).toEqual([...new Set(seqs)].sort((a, b) => a - b));
};
/** The band is on song 2: counted in, its playhead started, on this app and on 1.0.36. */
const onSongTwo = (member: ReturnType<typeof open>) => {
  expect(member.current.index).toBe(1);
  expect(member.current.playhead.state).toMatchObject({ on: true, songId: 'r2', bpm: 100, bar: 0 });
  expect(member.current.countIn.state).toMatchObject({ on: true, songId: 'r2', bpm: 100 });
  expect(on1036<PlayheadState>(PLAYHEAD_EVENT)).toMatchObject({ on: true, songId: 'r2' });
  expect(on1036<CountInState>(COUNTIN_EVENT)).toMatchObject({ on: true, songId: 'r2' });
  newerEachTime(PLAYHEAD_EVENT);
  newerEachTime(COUNTIN_EVENT);
  // Bluetooth is served the same states.
  expect(ble.live.filter((m) => m.event === PLAYHEAD_EVENT).map((m) => m.payload.seq)).toEqual(net.sent.filter((m) => m.event === PLAYHEAD_EVENT).map((m) => (m.payload as PlayheadState).seq));
  expect(ble.live.filter((m) => m.event === COUNTIN_EVENT).map((m) => m.payload.q)).toEqual(net.sent.filter((m) => m.event === COUNTIN_EVENT).map((m) => (m.payload as CountInState).seq));
};

describe.each<Kind>(['gig', 'rehearsal'])('Play on another song reaches the band: %s', (kind) => {
  // The first case also pays for the first render of all of Live (about 3 s alone, the others 0.6 s): more time on a busy machine.
  it('full screen, while song 1 plays', () => {
    const member = open(kind);
    playFirst();
    expect(member.current.playhead.state).toMatchObject({ on: true, songId: 'r1' });
    cue('Low Tide in Red Hook');
    press(/^Play in sync/);
    onSongTwo(member);
  }, 15_000);

  it('full screen, while song 1 is counted in', () => {
    const member = open(kind);
    press(/^Play in sync/);
    wait(1_500);
    cue('Low Tide in Red Hook');
    press(/^Play in sync/);
    onSongTwo(member);
  });

  it('full screen, song 1 stopped after its count-in had ended', () => {
    const member = open(kind);
    playFirst();
    if (kind === 'gig') holdStop();
    else press(/^Pause/);
    wait(2_000);
    expect(member.current.playhead.state?.on).toBe(false);
    if (kind === 'rehearsal') expect(member.current.playhead.state?.paused).toBe(true);
    cue('Low Tide in Red Hook');
    press(/^Play in sync/);
    onSongTwo(member);
  });

  it('full screen, and back to song 1 again', () => {
    const member = open(kind);
    playFirst();
    cue('Low Tide in Red Hook');
    press(/^Play in sync/);
    wait(9_000);
    cue('Canal Street');
    press(/^Play in sync/);
    expect(member.current.playhead.state).toMatchObject({ on: true, songId: 'r1' });
    expect(member.current.countIn.state).toMatchObject({ on: true, songId: 'r1' });
  });

  it('full screen, a row’s own Play while song 1 plays: the same, in one tap', () => {
    const member = open(kind);
    playFirst();
    press(/^Play Low Tide in Red Hook$/);
    onSongTwo(member);
    // The one that is on has nothing to start, and a second tap in the list, that quick, is none.
    expect(layer().queryByRole('button', { name: 'Play Low Tide in Red Hook' })).toBeNull();
    fireEvent.click(layer().getByRole('button', { name: 'Play Canal Street' }));
    expect(member.current.playhead.state).toMatchObject({ on: true, songId: 'r2' });
  });

  it('from the setlist and Live’s own Play, right after the tap', () => {
    const member = open(kind, false);
    const big = () => document.querySelector('[data-v2-transport] [data-state]') as HTMLElement;
    const row = () => {
      const tabs = screen.queryByRole('tablist', { name: 'Setlist' });
      if (tabs) fireEvent.click(within(tabs).getAllByRole('tab')[0]);
      return screen.getAllByText('Low Tide in Red Hook')[0];
    };
    fireEvent.click(big());
    wait(9_000);
    expect(member.current.playhead.state).toMatchObject({ on: true, songId: 'r1' });
    fireEvent.click(row());
    fireEvent.click(big());
    onSongTwo(member);
  });
});

it('rehearsal: Stop in Resume’s count-in from bar 1 goes back to paused, for the band too', () => {
  const member = open('rehearsal');
  press(/^Play in sync/);
  // Bar 1 begins about 4 s after the press; paused inside it.
  for (let i = 0; i < 100 && !layer().queryByRole('button', { name: /^Pause/ }); i++) wait(100);
  wait(300);
  press(/^Pause/);
  wait(1_000);
  expect(member.current.playhead.state).toMatchObject({ paused: true, bar: 0, songId: 'r1' });
  press(/^Resume/);
  wait(1_000);
  expect(member.current.playhead.state).toMatchObject({ on: true, songId: 'r1' });
  press(/^Stop the/);
  expect(member.current.playhead.state).toMatchObject({ on: false, paused: true, bar: 0, songId: 'r1' });
  expect(member.current.countIn.state?.on).toBe(false);
});

/**
 * Dec 27: "Following" in Live's bar did nothing. The screen asked for "Stay here", which only answers
 * someone looking around, and the tests' stand-in took the call and was happy. Here the hook is the real one.
 */
describe('a member taps Following: on their own, then back to the band', () => {
  function Member() {
    const live = useLive(false);
    return <StageMode title="Brooklyn Bowl" dateLabel="Wed Dec 23" steps={[]} songs={songs} bandId="b1" live={live as unknown as StageLiveControls} onClose={vi.fn()} />;
  }
  const was = [window.innerWidth, window.innerHeight];
  afterEach(() => void Object.assign(window, { innerWidth: was[0], innerHeight: was[1] }));

  const bar = () => document.querySelector('[data-v2-transport] [data-state]') as HTMLElement;
  const stage = () => document.querySelector('[data-bw-stage]') as HTMLElement;
  const title = () => [...stage().querySelectorAll('[data-v2-strip-title], [data-v2-title-row] h2')].map((e) => e.textContent);
  /** Their screen, and the leader's phone. */
  const member = () => {
    const leader = renderHook(() => useLive(true)).result;
    render(<Member />);
    act(() => leader.current.select(0));
    wait(1_000);
    return leader;
  };

  it.each([
    ['a phone', 390, 844],
    ['a tablet upright', 820, 1180],
    ['a tablet flat', 1180, 820],
    ['a computer', 1440, 900],
  ])('%s', (_, innerWidth, innerHeight) => {
    Object.assign(window, { innerWidth, innerHeight });
    localStorage.setItem('bw-song-view', 'lyrics');
    const leader = member();
    expect(bar()).toHaveAttribute('data-state', 'following');
    expect(title()).toContain('Canal Street');

    fireEvent.click(bar());
    expect(bar()).toHaveAttribute('data-state', 'follow');
    expect(bar()).toHaveTextContent(/^Follow\s*Back to the band$/);
    expect(stage()).toHaveTextContent('On your own');

    // The band goes on without them, and plays: their song stays, dark, and it doesn't go back by itself.
    act(() => leader.current.select(1));
    act(() => leader.current.playhead.set(startPlayhead({ from: leader.current.playhead.clientId!, songId: 'r2', bpm: 100, startAt: nowMs() })));
    wait(20_000);
    expect(title()).toContain('Canal Street');
    expect(bar()).toHaveAttribute('data-state', 'follow');
    expect(stage().querySelector('[data-line="0:0"]')).toBeTruthy();
    expect(stage().querySelector('[data-line][data-follow-now]')).toBeNull();

    // Played again from the top; back 6 s in: the band's song, at its second line (bars of 2.4 s, two to a line).
    act(() => leader.current.playhead.set(startPlayhead({ from: leader.current.playhead.clientId!, songId: 'r2', bpm: 100, startAt: nowMs(), prev: leader.current.playhead.state })));
    wait(6_000);
    fireEvent.click(bar());
    expect(bar()).toHaveAttribute('data-state', 'following');
    expect(title()).toContain('Low Tide in Red Hook');
    expect(stage()).not.toHaveTextContent('On your own');
    expect(document.querySelector('[data-line="0:1"]')).toHaveAttribute('data-follow-now');
    expect(document.querySelector('[data-line="0:0"]')).not.toHaveAttribute('data-follow-now');
  });

  // Following, Follow and Back share one place: a tap meant for the one before lands on the next.
  const stillWithTheBand = (leader: ReturnType<typeof member>) => {
    expect(bar()).toHaveAttribute('data-state', 'following');
    act(() => leader.current.select(1));
    expect(title()).toContain('Low Tide in Red Hook');
    // Once it has been there a moment it is a switch again.
    wait(600);
    fireEvent.click(bar());
    expect(bar()).toHaveAttribute('data-state', 'follow');
  };
  it('a double tap on Follow follows, and stays so', () => {
    const leader = member();
    fireEvent.click(bar());
    wait(5_000);
    fireEvent.click(bar());
    wait(150);
    fireEvent.click(bar());
    stillWithTheBand(leader);
  });
  it('a double tap on Following leaves the band, and stays so', () => {
    member();
    fireEvent.click(bar());
    wait(150);
    fireEvent.click(bar());
    expect(bar()).toHaveAttribute('data-state', 'follow');
  });
  it('Back, tapped just as the look around ends by itself: with the band, not on their own', () => {
    const leader = member();
    fireEvent.click(screen.getByRole('button', { name: 'Next song' }));
    expect(bar()).toHaveAttribute('data-state', 'back');
    for (let i = 0; i < 100 && bar().dataset.state === 'back'; i++) wait(100);
    fireEvent.click(bar());
    stillWithTheBand(leader);
  });
});
