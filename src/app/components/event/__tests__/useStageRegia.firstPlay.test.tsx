/**
 * A tap on Play is never lost (two real phones, 12-28): the loaded song's sound changes, the file is made or
 * comes in again, and Play is tapped before, during or after. It plays, or says it is preparing and then plays.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, act, cleanup, fireEvent } from '@testing-library/react';

const cachedMock = vi.fn();
const downloadMock = vi.fn();
const playableMock = vi.fn();
vi.mock('@/lib/regiaAudio', async () => ({
  audioFailureFor: (await vi.importActual<typeof import('@/lib/regiaAudio')>('@/lib/regiaAudio')).audioFailureFor,
  audioSession: () => () => true,
  cachedAudio: (...a: unknown[]) => cachedMock(...a),
  downloadAudio: (...a: unknown[]) => downloadMock(...a),
  playableUrl: (...a: unknown[]) => playableMock(...a),
  createRegiaPlayer: () => {
    throw new Error('the real player is never used in tests');
  },
}));
const saveMock = vi.fn();
vi.mock('@/lib/services/songs', () => ({
  replaceSetlistSongs: (...a: unknown[]) => saveMock(...a),
}));
const outputMock = vi.fn();
const playbackMock = vi.fn();
let outputChange: ((o: { kind: string; name: string }) => void) | null = null;
let interrupt: ((e: { state: 'began' | 'ended'; resume: boolean }) => void) | null = null;
vi.mock('@/lib/audioOutput', async () => {
  const real = await vi.importActual<typeof import('@/lib/audioOutput')>('@/lib/audioOutput');
  return {
    ...real,
    currentAudioOutput: () => outputMock(),
    setPlaybackSession: (on: boolean) => playbackMock(on),
    onAudioInterruption: (fn: typeof interrupt) => {
      interrupt = fn;
      return () => {
        interrupt = null;
      };
    },
    onAudioOutputChange: (fn: typeof outputChange) => {
      outputChange = fn;
      return () => {
        outputChange = null;
      };
    },
  };
});
const stopPlayerMock = vi.fn();
const madeMock = vi.fn();
let made: 'ready' | 'preparing' = 'ready';
vi.mock('@/lib/track/live', async (original) => ({
  ...(await original<typeof import('@/lib/track/live')>()),
  liveTrackUrl: (...a: unknown[]) => madeMock(...a),
  // Split: the click on the right. A song's "key" here is how many semitones tonight moves it.
  playsInLive: (s: { key?: string }, split: boolean) => (split || s.key ? { plan: { key: 'C', ok: { grid: false }, click: 0, track: 1 }, shift: Number(s.key ?? 0), split, meter: { time: '4/4' } } : null),
}));
vi.mock('@/lib/track/prepare', () => ({ usePreparer: () => ({ state: () => made, retry: () => {}, full: () => false, check: async () => {} }) }));
vi.mock('@/app/components/songs/track/useClickTrack', () => ({ useClickTrack: () => true }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'admin-1' }));
vi.mock('@/lib/audioPlayer', () => ({ stopPlayer: () => stopPlayerMock() }));

import { useStageRegia, type RegiaCue, type RegiaSong } from '../useStageRegia';
import type { StageRegiaBridge } from '../useStageLive';
import { playForAll, RegiaTransport, type RegiaSync } from '@/app/components/dashboard/StageRegiaTransport';
import type { StageSong } from '@/app/components/dashboard/StageMode';
import type { RegiaPlayer, RegiaPlayerSnapshot } from '@/lib/regiaAudio';
import { watchSound } from '@/test/soundWatch';

/** A player that plays at once and remembers what it was asked. */
function fakePlayer() {
  let snap: RegiaPlayerSnapshot = { status: 'idle', positionMs: 0, durationMs: null };
  const subs = new Set<() => void>();
  const set = (p: Partial<RegiaPlayerSnapshot>) => {
    snap = { ...snap, ...p };
    subs.forEach((f) => f());
  };
  const player: RegiaPlayer & { loaded: string[]; disposed: boolean; set: typeof set } = {
    loaded: [],
    disposed: false,
    set,
    load: vi.fn(async (url: string) => {
      player.loaded.push(url);
      set({ status: 'ready', positionMs: 0, durationMs: 180_000 });
      return true;
    }),
    play: vi.fn(async () => {
      set({ status: 'playing' });
      return true;
    }),
    pause: vi.fn(() => set({ status: 'paused' })),
    stop: vi.fn(async () => set({ status: 'ready', positionMs: 0 })),
    unload: vi.fn(() => set({ status: 'idle', positionMs: 0, durationMs: null })),
    snapshot: () => snap,
    subscribe: (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    dispose: vi.fn(() => {
      player.disposed = true;
    }),
  };
  return player;
}

const FILE = 'local:sb://song-files/b/audio/1.mp3';
const SONGS: RegiaSong[] = [
  { id: 'r1', songId: 's1', setNumber: 1, title: 'Harbor Lights', audio: 'sb://song-files/b/audio/1.mp3' },
  { id: 'r2', songId: 's2', setNumber: 1, title: 'Paper Boats', audio: 'sb://song-files/b/audio/2.mp3' },
];
const moved = SONGS.map((s) => (s.id === 'r1' ? { ...s, key: '2' } : s));

/** Live on the phone that plays the gig: its bar, and its own Play (the playhead starts, the cue comes back). */
/** `moves`: select does what Live's does, so another song's playhead stops when the leader moves. */
function setup({ moves = false } = {}) {
  const players: ReturnType<typeof fakePlayer>[] = [];
  const createPlayer = () => {
    const p = Object.assign(fakePlayer(), { seek: vi.fn() });
    p.seek.mockImplementation((ms: number) => p.set({ positionMs: ms }));
    players.push(p);
    return p;
  };
  const bridge: { current: StageRegiaBridge } = { current: {} };
  const send = vi.fn();
  const live = { sync: undefined as unknown as RegiaSync, regia: null as unknown as ReturnType<typeof useStageRegia>, plays: 0, counted: true, leads: true, setSongs: (_: RegiaSong[]) => {}, setCue: (_: RegiaCue | null) => {}, again: () => {} };
  const now = () => performance.timeOrigin + performance.now();
  const cueAt = (songId: string, ms = 100): RegiaCue => ({ songId, zeroAt: now() + ms, leaderZeroAt: now() + ms, clock: 'c' });
  function Live() {
    const [songs, setSongs] = React.useState(SONGS);
    const [cue, setCue] = React.useState<RegiaCue | null>(null);
    const [current, setCurrent] = React.useState('r1');
    const select = (i: number) => {
      if (!moves) return;
      setCurrent(songs[i].id!);
      setCue((c) => (c && c.songId !== songs[i].id ? null : c));
    };
    const [, setDrawn] = React.useState(0);
    const regia = useStageRegia({ eventId: 'gig-1', setlistId: 'list-1', open: true, isAdmin: true, myName: 'Anna', clientId: 'me', send, bridge, songs, currentId: current, select, jumpTo: () => {}, createPlayer, cue, leads: live.leads });
    const sync: RegiaSync = {
      play: (i) => {
        if (!live.counted) return false;
        live.plays += 1;
        select(i);
        setCue(cueAt(songs[i].id!));
        return true;
      },
      stop: () => setCue(null),
      // (As Live: the song and its file both over, nothing left to stop.)
      songId: regia.status === 'ended' ? null : cue?.songId ?? null,
    };
    React.useLayoutEffect(() => {
      regia.startWith.current = sync.play;
    });
    Object.assign(live, { sync, regia, setSongs, setCue, again: () => setDrawn((n) => n + 1) });
    return <RegiaTransport regia={regia} sync={sync} songs={songs as unknown as StageSong[]} index={songs.findIndex((s) => s.id === current)} canPrev={false} canNext onPrev={() => {}} onNext={() => select(1)} accent="#fff" />;
  }
  render(<Live />);
  act(() => live.regia.turnOn());
  return { live, send, cueAt, p: () => players[0] };
}
type H = ReturnType<typeof setup>;

/** Time goes on, the page is drawn, and the moment a stray tap is ignored in goes by too. */
const pass = async (ms = 700) => {
  await act(() => vi.advanceTimersByTimeAsync(ms));
  await act(() => vi.advanceTimersByTimeAsync(600));
};
const button = () => document.querySelector<HTMLButtonElement>('.bw-regia-dock [data-state]')!;
const tap = async (ms = 5) => {
  act(() => void fireEvent.click(button()));
  await pass(ms);
};
/** The mix is made: the preparer draws the page again. */
const isMade = async (h: H) => {
  made = 'ready';
  act(() => h.live.again());
  await pass();
};
/** The next file asked of the device waits until it is let in. */
const slow = () => {
  // Whichever it is: the file as it is from the device, or one that was made.
  let arrive!: () => void;
  playableMock.mockImplementationOnce((ref: string) => new Promise((r) => { arrive = () => r({ url: `local:${ref}`, local: true }); }));
  madeMock.mockImplementationOnce((ref: string, _id: string, how: { shift: number; split: boolean }) => new Promise((r) => { arrive = () => r(`made:${how.shift}:${how.split ? 'right' : 'stereo'}:${ref}`); }));
  return () => act(async () => { arrive(); await vi.advanceTimersByTimeAsync(700); });
};

/** The song played once, then left paused at 1:10 or stopped at the top, as on a gig between two goes. */
async function at(place: 'stopped' | 'paused') {
  const h = setup();
  await pass();
  // Paused by hand is the file alone; stopped is after the band's Play.
  if (place === 'paused') {
    await act(() => h.live.regia.play(0));
    await pass();
  } else await tap(700);
  expect(h.p().snapshot().status).toBe('playing');
  if (place === 'stopped') {
    act(() => h.live.setCue(null));
  } else {
    act(() => h.p().set({ positionMs: 70_000 }));
    await act(() => h.live.regia.pause());
  }
  await pass();
  vi.mocked(h.p().play).mockClear();
  vi.mocked(h.p().pause).mockClear();
  return h;
}

/**
 * What changes the loaded song's sound, and what Play must then sound (`makes`: there is a file to make). The count-in,
 * the app's or the band's, changes no file: it only decides whether Live's Play takes it (below).
 */
const CHANGES = {
  'the key, moved in the setlist by another admin': { change: (h: H) => act(() => h.live.setSongs(moved)), sounds: 'made:2:right', makes: true },
  'the click’s side, tapped back to stereo here': { change: (h: H) => act(() => h.live.regia.stereo!()), sounds: FILE, makes: false },
  'the key and then the click’s side': {
    change: (h: H) => {
      act(() => h.live.setSongs(moved));
      act(() => h.live.regia.stereo!());
    },
    sounds: 'made:2:stereo',
    makes: true,
  },
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  localStorage.clear();
  cachedMock.mockReset().mockResolvedValue(new Set());
  downloadMock.mockReset().mockResolvedValue({ ok: true });
  playableMock.mockReset().mockImplementation(async (ref: string) => ({ url: `local:${ref}`, local: true }));
  outputMock.mockReset().mockResolvedValue({ kind: 'usb', name: 'USB-C to 3.5mm' });
  playbackMock.mockReset().mockResolvedValue(undefined);
  made = 'ready';
  madeMock.mockReset().mockImplementation(async (ref: string, _id: string, how: { shift: number; split: boolean }) => `made:${how.shift}:${how.split ? 'right' : 'stereo'}:${ref}`);
  localStorage.setItem('bw-track-output', 'split');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe.each(Object.entries(CHANGES))('the first tap on Play after %s', (_, { change, sounds, makes }) => {
  const heard = (h: H, place: 'stopped' | 'paused') => {
    expect(h.p().loaded[h.p().loaded.length - 1]).toContain(sounds);
    expect(h.p().snapshot().status).toBe('playing');
    expect(h.p().play).toHaveBeenCalledTimes(1);
    expect(h.p().pause).not.toHaveBeenCalled();
    if (place === 'paused') expect(h.p().snapshot().positionMs).toBe(70_000);
  };

  describe.each(['stopped', 'paused'] as const)('%s', (place) => {
    it('after the file is in: it plays', async () => {
      const h = await at(place);
      change(h);
      await pass();
      await tap(700);
      heard(h, place);
    });

    it('while the file is coming in: the button stays Play, and it plays', async () => {
      const h = await at(place);
      const arrive = slow();
      change(h);
      await pass();
      expect(button().dataset.state).toBe('play');
      await tap();
      await arrive();
      heard(h, place);
    });

    it.runIf(makes)('before the file is made: it says it is preparing, then plays by itself', async () => {
      const h = await at(place);
      made = 'preparing';
      change(h);
      await pass();
      await tap(700);
      expect(h.p().play).not.toHaveBeenCalled();
      expect(document.body.textContent).toContain('It plays as soon as it’s ready.');
      await isMade(h);
      heard(h, place);
      expect(document.body.textContent).not.toContain('It plays as soon as it’s ready.');
    });

    it('a double tap doesn’t stop what the first started', async () => {
      const h = await at(place);
      change(h);
      await pass();
      await act(async () => void fireEvent.click(button()));
      await act(() => vi.advanceTimersByTimeAsync(150));
      await act(async () => void fireEvent.click(button()));
      await pass();
      heard(h, place);
    });

    it.runIf(makes)('a second tap while it is being made calls it off', async () => {
      const h = await at(place);
      made = 'preparing';
      change(h);
      await pass();
      await tap(100);
      await tap(100);
      await isMade(h);
      expect(h.p().play).not.toHaveBeenCalled();
    });
  });
});

// The two phones' K5: the side is tapped back to stereo while the song in the other key plays; Stop; Play.
describe('stereo tapped while it plays, then Stop, then Play', () => {
  it.each(['made before the Play', 'made after it'])('%s: one start', async (when) => {
    const h = setup();
    await pass();
    act(() => h.live.setSongs(moved));
    await pass();
    await tap(700);
    expect(h.p().snapshot().status).toBe('playing');
    if (when === 'made after it') made = 'preparing';
    act(() => h.live.regia.stereo!());
    await pass();
    act(() => h.live.setCue(null));
    await act(() => vi.advanceTimersByTimeAsync(100));
    await pass();
    vi.mocked(h.p().play).mockClear();
    await tap(700);
    if (when === 'made after it') await isMade(h);
    expect(h.p().loaded[h.p().loaded.length - 1]).toContain('made:2:stereo');
    expect(h.p().play).toHaveBeenCalledTimes(1);
    expect(h.p().snapshot().status).toBe('playing');
  });
});

describe('a Play kept until its file is made', () => {
  const waiting = async () => {
    const h = await at('stopped');
    made = 'preparing';
    act(() => h.live.setSongs(moved));
    await pass();
    await tap(700);
    return h;
  };

  it('Stop takes it back', async () => {
    const h = await waiting();
    await act(() => h.live.regia.stop());
    await isMade(h);
    expect(h.p().play).not.toHaveBeenCalled();
  });

  it('a count Live can’t take: the file starts by itself, once', async () => {
    const h = await waiting();
    h.live.counted = false;
    await isMade(h);
    expect(h.p().play).toHaveBeenCalledTimes(1);
    expect(h.p().snapshot().status).toBe('playing');
  });

  it('it couldn’t be made: it says why, and nothing starts later', async () => {
    const h = await waiting();
    made = 'failed' as typeof made;
    act(() => h.live.again());
    await pass();
    expect(document.body.textContent).not.toContain('It plays as soon as it’s ready.');
    expect(h.live.regia.kept).toBeNull();
    await isMade(h);
    expect(h.p().play).not.toHaveBeenCalled();
  });

  it('another phone leads: the Play here takes the lead first, then waits for the file, and starts once', async () => {
    const h = await at('stopped');
    h.live.leads = false;
    made = 'preparing';
    act(() => h.live.setSongs(moved));
    await pass();
    await tap(700);
    expect(h.live.regia.leadAsk).toBe(0);
    h.live.leads = true;
    act(() => h.live.again());
    await pass();
    expect(document.body.textContent).toContain('It plays as soon as it’s ready.');
    await isMade(h);
    expect(h.p().play).toHaveBeenCalledTimes(1);
    expect(h.p().snapshot().status).toBe('playing');
  });

  it('the lead goes to another phone while it waits: this Play is over', async () => {
    const h = await waiting();
    h.live.leads = false;
    act(() => h.live.again());
    await isMade(h);
    expect(h.p().play).not.toHaveBeenCalled();
  });

  it('the band hears of one start only', async () => {
    const h = await waiting();
    h.send.mockClear();
    const before = h.live.plays;
    await isMade(h);
    await pass(5_000);
    expect(h.live.plays - before).toBe(1);
    const said = h.send.mock.calls.map(([s]) => s.playing);
    expect(said.filter((on, i) => on && !said[i - 1])).toHaveLength(1);
  });

  it('turning Playback off drops it', async () => {
    const h = await waiting();
    act(() => h.live.regia.turnOff());
    await isMade(h);
    expect(h.live.plays).toBe(1);
  });
});

// Who leads is another phone: its Play arrives here as the cue.
describe('the leader’s Play, on the phone that plays, before its file is made', () => {
  it('it says it is preparing, then joins in once, where the band is', async () => {
    const h = await at('stopped');
    made = 'preparing';
    madeMock.mockImplementation(async () => null);
    act(() => h.live.setSongs(moved));
    await pass();
    act(() => h.live.setCue(h.cueAt('r1')));
    await pass(8_000);
    expect(h.p().play).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('It plays as soon as it’s ready.');
    madeMock.mockImplementation(async (ref: string) => `made:2:right:${ref}`);
    await isMade(h);
    expect(h.p().play).toHaveBeenCalledTimes(1);
    expect(h.p().snapshot().status).toBe('playing');
    expect(h.p().snapshot().positionMs).toBeGreaterThan(8_000);
  });

  it('the band stopped meanwhile: nothing starts', async () => {
    const h = await at('stopped');
    made = 'preparing';
    madeMock.mockImplementation(async () => null);
    act(() => h.live.setSongs(moved));
    await pass();
    act(() => h.live.setCue(h.cueAt('r1')));
    await pass();
    act(() => h.live.setCue(null));
    await pass();
    madeMock.mockImplementation(async (ref: string) => `made:2:right:${ref}`);
    await isMade(h);
    expect(h.p().play).not.toHaveBeenCalled();
  });
});

// 12-29 (review of join-2-1): a kept Play must never start music nobody wants any more.
const READY = 'Harbor Lights is ready. Tap Play.';
const LATE = '“Harbor Lights” is already under way: its track isn’t playing.';
const PLAYS = 'It plays as soon as it’s ready.';
const says = () => document.body.textContent!;
const hide = (hidden: boolean) =>
  act(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  });

describe('a kept Play is let go when anything happened since the tap', () => {
  const waiting = async (place: 'stopped' | 'paused' = 'stopped') => {
    const h = await at(place);
    made = 'preparing';
    act(() => h.live.setSongs(moved));
    await pass();
    await tap(100);
    expect(says()).toContain(PLAYS);
    h.send.mockClear();
    return h;
  };
  afterEach(() => hide(false));

  const letGo = async (h: H) => {
    const before = h.live.plays;
    await isMade(h);
    await pass(3_000);
    expect(h.p().play).not.toHaveBeenCalled();
    expect(h.live.plays).toBe(before);
    expect(h.send.mock.calls.filter(([s]) => s.playing)).toHaveLength(0);
    expect(says()).toContain(READY);
    expect(button().dataset.state).toBe('play');
    // The next tap is a Play like any other.
    await tap(700);
    expect(h.p().play).toHaveBeenCalledTimes(1);
    expect(says()).not.toContain(READY);
  };

  it.each([
    ['the app was hidden, then back', async (_: H) => {
      await hide(true);
      await hide(false);
    }],
    ['the phone was locked (the page was put away)', async (_: H) => {
      act(() => void window.dispatchEvent(new Event('pagehide')));
    }],
    ['a call came in, and ended', async (_: H) => {
      act(() => interrupt!({ state: 'began', resume: false }));
      act(() => interrupt!({ state: 'ended', resume: true }));
      await pass();
    }],
    ['the cable was pulled out and put back', async (_: H) => {
      await act(async () => outputChange!({ kind: 'speaker', name: 'Phone speaker' }));
      await act(async () => outputChange!({ kind: 'usb', name: 'USB-C to 3.5mm' }));
    }],
    ['the key was changed again', async (h: H) => {
      act(() => h.live.setSongs(SONGS.map((s) => (s.id === 'r1' ? { ...s, key: '3' } : s))));
      await pass();
    }],
  ])('%s', async (_, happens) => {
    const h = await waiting();
    await happens(h);
    expect(says()).not.toContain(PLAYS);
    await letGo(h);
  });

  it('stereo chosen meanwhile', async () => {
    const h = await waiting();
    act(() => h.live.regia.stereo!());
    await pass();
    await letGo(h);
    expect(h.p().loaded[h.p().loaded.length - 1]).toContain('made:2:stereo');
  });

  it('stereo chosen meanwhile, so there is no file left to make: it still waits for a tap', async () => {
    // Only the click was being made: stereo plays the file as it is.
    const h = setup();
    await pass();
    made = 'preparing';
    act(() => h.live.again());
    await pass();
    await tap(100);
    expect(says()).toContain(PLAYS);
    act(() => h.live.regia.stereo!());
    await pass();
    expect(h.p().play).not.toHaveBeenCalled();
    expect(says()).toContain(READY);
  });

  it('ready after 5.1 seconds', async () => {
    const h = await at('stopped');
    made = 'preparing';
    act(() => h.live.setSongs(moved));
    await pass();
    await act(async () => void fireEvent.click(button()));
    await act(() => vi.advanceTimersByTimeAsync(5_100));
    expect(says()).toContain('Preparing');
    expect(says()).not.toContain(PLAYS);
    h.send.mockClear();
    await letGo(h);
  });

  it('ready after 4.5 seconds: it starts', async () => {
    const h = await waiting();
    await act(() => vi.advanceTimersByTimeAsync(3_900));
    await isMade(h);
    expect(h.p().play).toHaveBeenCalledTimes(1);
  });

  it('paused at 1:10 and let go: the next tap goes on from there', async () => {
    const h = await waiting('paused');
    await hide(true);
    await hide(false);
    await letGo(h);
    expect(h.p().snapshot().positionMs).toBe(70_000);
  });

  it('somebody in the band counts: never by itself', async () => {
    const h = await at('stopped');
    h.live.regia.byBand.current = true;
    made = 'preparing';
    act(() => h.live.setSongs(moved));
    await pass();
    await tap(100);
    expect(says()).not.toContain(PLAYS);
    h.send.mockClear();
    await letGo(h);
  });

  it('one tap on Preparing calls it off, without a hold, back to how it was', async () => {
    const h = await waiting();
    const before = button().textContent;
    await pass();
    await tap(100);
    expect(says()).not.toContain(PLAYS);
    expect(button().textContent).toBe(before);
    await isMade(h);
    expect(h.p().play).not.toHaveBeenCalled();
    expect(says()).not.toContain(READY);
  });

  it('another song sounding: it is never cut, by the tap, the call-off or the file arriving', async () => {
    const two = SONGS.map((s) => (s.id === 'r2' ? { ...s, key: '2' } : s));
    const h = setup();
    await pass();
    act(() => h.live.setSongs(two));
    await pass();
    await tap(700);
    expect(h.p().snapshot().status).toBe('playing');
    made = 'preparing';
    act(() => h.live.again());
    await pass();
    vi.mocked(h.p().play).mockClear();
    await act(() => h.live.regia.play(1));
    await pass();
    await act(() => h.live.regia.play(1));
    await pass();
    expect(h.live.regia.kept).toBeNull();
    expect(h.p().snapshot().status).toBe('playing');
    await act(() => h.live.regia.play(1));
    await isMade(h);
    expect(h.p().play).not.toHaveBeenCalled();
    expect(h.p().pause).not.toHaveBeenCalled();
    expect(h.p().stop).not.toHaveBeenCalled();
    expect(h.p().snapshot().status).toBe('playing');
    expect(says()).toContain('Paper Boats is ready. Tap Play.');
  });
});

describe('a count made elsewhere, on the phone that plays: never late, never from the top', () => {
  const counted = async (after: number) => {
    const h = await at('stopped');
    made = 'preparing';
    madeMock.mockImplementation(async () => null);
    act(() => h.live.setSongs(moved));
    await pass();
    act(() => h.live.setCue(h.cueAt('r1')));
    await act(() => vi.advanceTimersByTimeAsync(after));
    madeMock.mockImplementation(async (ref: string) => `made:2:right:${ref}`);
    await isMade(h);
    return h;
  };

  it('16 seconds past bar 1: it says why and what to do, and stays silent', async () => {
    const h = await counted(16_000);
    expect(h.p().play).not.toHaveBeenCalled();
    expect(says()).toContain(LATE);
  });

  it('past the end of the song: silent', async () => {
    const h = await counted(200_000);
    expect(h.p().play).not.toHaveBeenCalled();
    expect(says()).toContain(LATE);
  });

  it('a file that is there, asked for past its end: silent, not from the top', async () => {
    const h = await at('stopped');
    act(() => h.live.setCue({ ...h.cueAt('r1'), zeroAt: performance.timeOrigin + performance.now() - 200_000 }));
    await pass();
    expect(h.p().play).not.toHaveBeenCalled();
    expect(says()).toContain(LATE);
  });

  it('paused while the band went past the end: Play doesn’t start it from the top', async () => {
    const h = await at('stopped');
    await tap(700);
    await act(() => h.live.regia.pause());
    await act(() => vi.advanceTimersByTimeAsync(200_000));
    vi.mocked(h.p().play).mockClear();
    await act(() => h.live.regia.toggle());
    await pass();
    expect(h.p().play).not.toHaveBeenCalled();
    expect(says()).toContain(LATE);
  });
});

// 12-29 (second review): one song after the other, the most ordinary road of a gig. Play on B while A's playhead is on.
describe('from song A to song B, whose file may not be made yet', () => {
  const two = SONGS.map((s) => (s.id === 'r2' ? { ...s, key: '2' } : s));
  const B_READY = 'Paper Boats is ready. Tap Play.';
  const says = () => document.body.textContent!;
  const playing = (h: H) => h.p().snapshot().status === 'playing';
  const onB = (h: H) => h.p().loaded[h.p().loaded.length - 1].includes('audio/2.mp3');

  type A = 'sounding' | 'over' | 'paused';
  const onA = async (a: A, b: 'made' | 'not made') => {
    const h = setup({ moves: true });
    await pass();
    act(() => h.live.setSongs(two));
    await pass();
    await tap(700);
    expect(playing(h)).toBe(true);
    if (a === 'over') await act(async () => h.p().set({ status: 'ended', positionMs: 180_000 }));
    if (a === 'paused') await act(() => h.live.regia.pause());
    await pass();
    if (b === 'not made') {
      made = 'preparing';
      act(() => h.live.again());
      await pass();
    }
    vi.mocked(h.p().play).mockClear();
    h.live.plays = 0;
    return h;
  };
  /** Play on B, as each road does it. */
  const ROADS = {
    'from the bar': async (h: H) => {
      await act(async () => void fireEvent.click(document.querySelector<HTMLButtonElement>('[aria-label="Next song"]')!));
      await pass();
      await tap(100);
    },
    'from its row': async (h: H) => {
      await act(async () => playForAll(h.live.regia, h.live.sync, 1));
      await act(() => vi.advanceTimersByTimeAsync(100));
    },
    'from “Next: B”': async (h: H) => {
      await tap(100);
    },
  };
  const cases = (['sounding', 'over', 'paused'] as const).flatMap((a) =>
    (Object.keys(ROADS) as (keyof typeof ROADS)[]).filter((r) => r !== 'from “Next: B”' || a === 'over').flatMap((road) => (['the app', 'the band'] as const).map((counts) => [a, road, counts] as const)),
  );

  describe.each(cases)('A %s, Play on B %s, %s counts', (a, road, counts) => {
    const start = async (b: 'made' | 'not made') => {
      const h = await onA(a, b);
      h.live.regia.byBand.current = counts === 'the band';
      await ROADS[road](h);
      return h;
    };
    const oneStart = (h: H) => {
      expect(onB(h)).toBe(true);
      expect(playing(h)).toBe(true);
      expect(h.p().play).toHaveBeenCalledTimes(1);
    };

    it('B made: it plays', async () => {
      const h = await start('made');
      await pass();
      oneStart(h);
    });

    it('B made within 5 seconds: it starts by itself only when the app counts', async () => {
      const h = await start('not made');
      expect(says()).toContain(counts === 'the app' ? 'It plays as soon as it’s ready.' : 'Tap Play when it’s ready.');
      expect(playing(h)).toBe(false);
      await isMade(h);
      if (counts === 'the app') return oneStart(h);
      expect(h.p().play).not.toHaveBeenCalled();
      expect(says()).toContain(B_READY);
      await tap(700);
      oneStart(h);
    });

    it('B made after 5 seconds: it says ready, and the next tap plays', async () => {
      const h = await start('not made');
      await act(() => vi.advanceTimersByTimeAsync(6_000));
      await isMade(h);
      expect(h.p().play).not.toHaveBeenCalled();
      expect(says()).toContain(B_READY);
      await tap(700);
      oneStart(h);
    });
  });

  it('two people, the playback runner not leading: Play takes the lead, then the same rule', async () => {
    const h = await onA('sounding', 'not made');
    h.live.leads = false;
    act(() => h.live.again());
    await act(async () => void (await h.live.regia.play(1)));
    expect(h.live.regia.leadAsk).toBe(1);
    h.live.leads = true;
    act(() => h.live.again());
    await pass();
    await isMade(h);
    expect(onB(h) && playing(h)).toBe(true);
    expect(h.p().play).toHaveBeenCalledTimes(1);
  });

  // Who leads is another phone: A's playhead stops, then B's count arrives here.
  describe.each(['sounding', 'over', 'paused'] as const)('two people, the leader on another phone, A %s', (a) => {
    it.each([
      ['made at once', 0, true],
      ['made within 15 seconds of bar 1', 8_000, true],
      ['made later', 17_000, false],
    ])('B %s', async (_, after, joins) => {
      const h = await onA(a, after ? 'not made' : 'made');
      h.live.leads = false;
      if (after) madeMock.mockImplementation(async () => null);
      act(() => h.live.setCue(null));
      await pass();
      act(() => h.live.setCue(h.cueAt('r2')));
      if (after) {
        await act(() => vi.advanceTimersByTimeAsync(after));
        madeMock.mockImplementation(async (ref: string) => `made:2:right:${ref}`);
        await isMade(h);
      } else await pass();
      expect(h.p().play).toHaveBeenCalledTimes(joins ? 1 : 0);
      if (!joins) {
        expect(says()).toContain('“Paper Boats” is already under way: its track isn’t playing.');
        expect(says()).not.toContain('Start the song again');
      }
    });
  });

  it.each(['stopAll', 'the leader’s Stop'])('a Stop pressed (%s) still takes back the kept Play', async (how) => {
    const h = await onA('sounding', 'not made');
    await ROADS['from its row'](h);
    if (how === 'stopAll') await act(async () => void (await h.live.regia.stop()));
    else act(() => h.live.regia.dropKept());
    await isMade(h);
    expect(h.p().play).not.toHaveBeenCalled();
    expect(says()).not.toContain(B_READY);
  });
});

describe('a tap on “Preparing…” always does something that shows', () => {
  const says = () => document.body.textContent!;
  const waiting = async () => {
    const h = await at('stopped');
    made = 'preparing';
    act(() => h.live.setSongs(moved));
    await pass();
    await tap(100);
    return h;
  };

  it('once the promise is gone, a tap asks again: the line is back, and it plays', async () => {
    const h = await waiting();
    await act(() => vi.advanceTimersByTimeAsync(6_000));
    expect(says()).not.toContain('It plays as soon as it’s ready.');
    expect(says()).toContain('Tap Play when it’s ready.');
    await tap(100);
    expect(says()).toContain('It plays as soon as it’s ready.');
    await isMade(h);
    expect(h.p().play).toHaveBeenCalledTimes(1);
  });

  it('the band counts: a tap keeps it, never drops it, and the line shows again', async () => {
    const h = await at('stopped');
    h.live.regia.byBand.current = true;
    made = 'preparing';
    act(() => h.live.setSongs(moved));
    await pass();
    await tap(700);
    const line = () => document.querySelector('[data-kept-line]');
    const first = line();
    expect(first?.textContent).toBe('Tap Play when it’s ready.');
    await tap(700);
    expect(line()).not.toBe(first);
    expect(h.live.regia.kept).toBe('r1');
    await isMade(h);
    expect(says()).toContain('Harbor Lights is ready. Tap Play.');
  });

  it('a count made elsewhere, too late: the leader is told to start it again', async () => {
    const h = await at('stopped');
    act(() => h.live.setCue({ ...h.cueAt('r1'), zeroAt: performance.timeOrigin + performance.now() - 200_000 }));
    await pass();
    expect(says()).toContain('“Harbor Lights” is already under way: its track isn’t playing. Start the song again to hear it.');
  });
});

describe('Live with its player on, on Android, and nothing pressed', () => {
  it('plays nothing', async () => {
    const heard = watchSound();
    setup();
    await pass(3000);
    expect(heard).toEqual([]);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});
