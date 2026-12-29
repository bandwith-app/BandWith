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
vi.mock('@/lib/audioOutput', async () => {
  const real = await vi.importActual<typeof import('@/lib/audioOutput')>('@/lib/audioOutput');
  return {
    ...real,
    currentAudioOutput: () => outputMock(),
    setPlaybackSession: (on: boolean) => playbackMock(on),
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
import { RegiaTransport, type RegiaSync } from '@/app/components/dashboard/StageRegiaTransport';
import type { StageSong } from '@/app/components/dashboard/StageMode';
import type { RegiaPlayer, RegiaPlayerSnapshot } from '@/lib/regiaAudio';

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
function setup() {
  const players: ReturnType<typeof fakePlayer>[] = [];
  const createPlayer = () => {
    const p = Object.assign(fakePlayer(), { seek: vi.fn() });
    p.seek.mockImplementation((ms: number) => p.set({ positionMs: ms }));
    players.push(p);
    return p;
  };
  const bridge: { current: StageRegiaBridge } = { current: {} };
  const send = vi.fn();
  const live = { regia: null as unknown as ReturnType<typeof useStageRegia>, plays: 0, counted: true, leads: true, setSongs: (_: RegiaSong[]) => {}, setCue: (_: RegiaCue | null) => {}, again: () => {} };
  const now = () => performance.timeOrigin + performance.now();
  const cueAt = (songId: string, ms = 100): RegiaCue => ({ songId, zeroAt: now() + ms, leaderZeroAt: now() + ms, clock: 'c' });
  function Live() {
    const [songs, setSongs] = React.useState(SONGS);
    const [cue, setCue] = React.useState<RegiaCue | null>(null);
    const [, setDrawn] = React.useState(0);
    const regia = useStageRegia({ eventId: 'gig-1', setlistId: 'list-1', open: true, isAdmin: true, myName: 'Anna', clientId: 'me', send, bridge, songs, currentId: 'r1', select: () => {}, jumpTo: () => {}, createPlayer, cue, leads: live.leads });
    const sync: RegiaSync = {
      play: (i) => {
        if (!live.counted) return false;
        live.plays += 1;
        setCue(cueAt(songs[i].id!));
        return true;
      },
      stop: () => setCue(null),
      songId: cue?.songId ?? null,
    };
    React.useLayoutEffect(() => {
      regia.startWith.current = sync.play;
    });
    Object.assign(live, { regia, setSongs, setCue, again: () => setDrawn((n) => n + 1) });
    return <RegiaTransport regia={regia} sync={sync} songs={songs as unknown as StageSong[]} index={0} canPrev={false} canNext onPrev={() => {}} onNext={() => {}} accent="#fff" />;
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

    it.runIf(makes)('two taps while it is being made: one start', async () => {
      const h = await at(place);
      made = 'preparing';
      change(h);
      await pass();
      await tap(700);
      await tap(700);
      await isMade(h);
      heard(h, place);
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

  it('a count Live can’t take (the band’s own): the file starts by itself, once', async () => {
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
    await pass(20_000);
    expect(h.p().play).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('It plays as soon as it’s ready.');
    madeMock.mockImplementation(async (ref: string) => `made:2:right:${ref}`);
    await isMade(h);
    expect(h.p().play).toHaveBeenCalledTimes(1);
    expect(h.p().snapshot().status).toBe('playing');
    expect(h.p().snapshot().positionMs).toBeGreaterThan(19_000);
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
