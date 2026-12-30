import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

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
vi.mock('@/lib/track/prepare', () => ({ usePreparer: () => ({ state: () => made, retry: () => {}, full: () => false }) }));
vi.mock('@/app/components/songs/track/useClickTrack', () => ({ useClickTrack: () => true }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'admin-1' }));
vi.mock('@/lib/audioPlayer', () => ({ stopPlayer: () => stopPlayerMock() }));

import { useStageRegia, type RegiaCue, type RegiaSong } from '../useStageRegia';
import type { StageRegiaBridge } from '../useStageLive';
import type { RegiaPlayer, RegiaPlayerSnapshot } from '@/lib/regiaAudio';
import type { RegiaState } from '@/lib/stageRegia';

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

const SONGS: RegiaSong[] = [
  { id: 'r1', songId: 's1', setNumber: 1, title: 'Volare', audio: 'sb://song-files/b/audio/1.mp3' },
  { id: 'r2', songId: 's2', setNumber: 1, title: 'Azzurro', audio: 'sb://song-files/b/audio/2.mp3' },
  { id: 'r3', songId: 's3', setNumber: 2, title: 'Senza audio' },
];

const setup = (over: Partial<Parameters<typeof useStageRegia>[0]> = {}) => {
  const bridge: { current: StageRegiaBridge } = { current: {} };
  const send = vi.fn();
  const select = vi.fn();
  const jumpTo = vi.fn();
  const players: ReturnType<typeof fakePlayer>[] = [];
  const createPlayer = vi.fn(() => {
    const p = fakePlayer();
    players.push(p);
    return p;
  });
  const hook = renderHook((p: Partial<Parameters<typeof useStageRegia>[0]>) =>
    useStageRegia({
      eventId: 'gig-1',
      setlistId: 'list-1',
      open: true,
      isAdmin: true,
      myName: 'Anna',
      clientId: 'me',
      send,
      bridge,
      songs: SONGS,
      currentId: 'r1',
      select,
      jumpTo,
      createPlayer,
      ...over,
      ...p,
    }),
  { initialProps: {} });
  return { ...hook, bridge, send, select, jumpTo, createPlayer, players };
};

const remote = (over: Partial<RegiaState> = {}): RegiaState => ({
  seq: Number.MAX_SAFE_INTEGER - 10,
  from: 'other',
  on: true,
  name: 'Marco',
  songId: 'r2',
  title: 'Azzurro',
  playing: true,
  positionMs: 12_000,
  durationMs: 200_000,
  ...over,
});

beforeEach(() => {
  localStorage.clear();
  cachedMock.mockReset().mockResolvedValue(new Set());
  downloadMock.mockReset().mockResolvedValue({ ok: true });
  playableMock.mockReset().mockImplementation(async (ref: string) => ({ url: `local:${ref}`, local: true }));
  saveMock.mockReset();
  stopPlayerMock.mockReset();
  outputMock.mockReset().mockResolvedValue({ kind: 'usb', name: 'USB-C to 3.5mm' });
  playbackMock.mockReset().mockResolvedValue(undefined);
  outputChange = null;
});


// The file in the player is how it was asked for when it was loaded. A change (stereo, the setlist's key) reaches it:
// never cutting what sounds, at once when it doesn't.
const settle = () => act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });
const withSeek = (p: ReturnType<typeof fakePlayer>) => Object.assign(p, { seek: vi.fn((ms: number) => p.set({ positionMs: ms })) });
const FILE = 'local:sb://song-files/b/audio/1.mp3';

async function playing(over: Parameters<typeof setup>[0] = {}) {
  const h = setup(over);
  act(() => h.result.current.turnOn());
  const p = withSeek(h.players[0]);
  await act(() => h.result.current.play(0));
  await settle();
  return { ...h, p };
}
const tapStereo = async (h: { result: { current: ReturnType<typeof useStageRegia> } }) => {
  act(() => h.result.current.stereo!());
  await settle();
};

describe('useStageRegia: the loaded file follows the output and the key', () => {
  beforeEach(() => {
    made = 'ready';
    madeMock.mockReset().mockImplementation(async (ref: string, _id: string, how: { shift: number; split: boolean }) => `made:${how.shift}:${how.split ? 'right' : 'stereo'}:${ref}`);
    localStorage.setItem('bw-track-output', 'split');
  });

  it('stereo while it sounds: nothing is cut, it says so; Pause reloads at the place, Play goes on in stereo', async () => {
    const h = await playing();
    act(() => h.p.set({ positionMs: 42_000 }));
    await tapStereo(h);
    expect(h.p.loaded).toHaveLength(1);
    expect(h.result.current.status).toBe('playing');
    expect(h.result.current.nextPlay).toBe('stereo');
    h.send.mockClear();
    await act(() => h.result.current.toggle());
    await settle();
    expect(h.p.loaded).toEqual([expect.stringContaining('right'), FILE]);
    expect(h.p.snapshot().positionMs).toBe(42_000);
    expect(h.result.current.nextPlay).toBeNull();
    // Whoever follows never sees it at the top.
    expect(h.send.mock.calls.map(([s]) => [s.playing, s.positionMs])).toEqual(expect.arrayContaining([[false, 42_000]]));
    expect(h.send.mock.calls.every(([s]) => s.positionMs === 42_000)).toBe(true);
    await act(() => h.result.current.toggle());
    expect(h.p.loaded).toHaveLength(2);
    expect(h.result.current.status).toBe('playing');
  });

  it('paused: it reloads at once, keeping the place', async () => {
    const h = await playing();
    await act(() => h.result.current.toggle());
    act(() => h.p.set({ positionMs: 7_000 }));
    await tapStereo(h);
    expect(h.p.loaded).toEqual([expect.stringContaining('right'), FILE]);
    expect(h.p.snapshot()).toMatchObject({ status: 'ready', positionMs: 7_000 });
    expect(h.p.play).toHaveBeenCalledTimes(1);
  });

  it('stopped: reloads at once, at the top; Play then loads nothing more', async () => {
    const h = await playing();
    await act(() => h.result.current.stop());
    await tapStereo(h);
    await act(() => h.result.current.play(0));
    expect(h.p.loaded).toEqual([expect.stringContaining('right'), FILE]);
  });

  it('the setlist key of the loaded song changed: the new one, once it is made', async () => {
    localStorage.clear();
    const h = await playing();
    await act(() => h.result.current.toggle());
    made = 'preparing';
    const moved = SONGS.map((s) => (s.id === 'r1' ? { ...s, key: '-2' } : s));
    h.rerender({ songs: moved });
    await settle();
    expect(h.p.loaded).toEqual([FILE]);
    made = 'ready';
    h.rerender({ songs: [...moved] });
    await settle();
    expect(h.p.loaded).toEqual([FILE, expect.stringContaining('made:-2')]);
  });

  it('Play while the new file is on its way waits for it: one load, and it starts at the place', async () => {
    const h = await playing();
    await act(() => h.result.current.toggle());
    act(() => h.p.set({ positionMs: 9_000 }));
    let arrive!: (url: { url: string; local: boolean }) => void;
    playableMock.mockImplementationOnce(() => new Promise((r) => { arrive = r; }));
    await tapStereo(h);
    let done!: Promise<void>;
    act(() => { done = h.result.current.toggle(); });
    await act(async () => { arrive({ url: FILE, local: true }); await done; });
    expect(h.p.loaded).toEqual([expect.stringContaining('right'), FILE]);
    expect(h.p.snapshot()).toMatchObject({ status: 'playing', positionMs: 9_000 });
  });

  it('a later change wins over one still loading', async () => {
    const h = await playing();
    await act(() => h.result.current.toggle());
    let arrive!: (url: { url: string; local: boolean }) => void;
    playableMock.mockImplementationOnce(() => new Promise((r) => { arrive = r; }));
    await tapStereo(h);
    h.rerender({ songs: SONGS.map((s) => (s.id === 'r1' ? { ...s, key: '3' } : s)) });
    await settle();
    await act(async () => { arrive({ url: FILE, local: true }); });
    await settle();
    expect(h.p.loaded[h.p.loaded.length - 1]).toContain('made:3:stereo');
    expect(h.p.loaded).toHaveLength(2);
  });

  it('stereo during the count-in: the song starts in stereo, on the same moment', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
    try {
      const h = setup();
      act(() => h.result.current.turnOn());
      const zero = performance.timeOrigin + performance.now() + 3_000;
      h.rerender({ cue: { songId: 'r1', zeroAt: zero, leaderZeroAt: zero, clock: 'c' } });
      const p = withSeek(h.players[0]);
      await act(() => vi.advanceTimersByTimeAsync(500));
      act(() => h.result.current.stereo!());
      await act(() => vi.advanceTimersByTimeAsync(3_000));
      expect(p.loaded).toEqual([expect.stringContaining('right'), FILE]);
      expect(p.play).toHaveBeenCalledTimes(1);
      expect(h.result.current.status).toBe('playing');
    } finally {
      vi.useRealTimers();
    }
  });
});

// Walk 11 M1. Another phone edits the song while it plays on stage: never cut, its Stop in reach, the
// change counts from the next Play.
describe('useStageRegia: the file taken off its song from another phone', () => {
  const bare: RegiaSong[] = [{ ...SONGS[0], audio: undefined }, ...SONGS.slice(1)];

  it('removed while it plays: it goes on; paused, it is let go and Play sends nothing', async () => {
    const h = await playing();
    h.rerender({ songs: bare });
    await settle();
    expect(h.result.current.status).toBe('playing');
    expect(h.p.pause).not.toHaveBeenCalled();
    act(() => h.result.current.pause());
    await settle();
    expect(h.p.unload).toHaveBeenCalled();
    vi.mocked(h.p.play).mockClear();
    await act(() => h.result.current.toggle());
    await settle();
    expect(h.p.play).not.toHaveBeenCalled();
    expect(h.result.current.error).toMatchObject({ kind: 'no-audio' });
  });

  it('replaced while it plays: it goes on; the next Play takes the new one', async () => {
    const h = await playing();
    h.rerender({ songs: [{ ...SONGS[0], audio: 'sb://song-files/b/audio/new.mp3' }, ...SONGS.slice(1)] });
    await settle();
    expect(h.p.loaded).toEqual([FILE]);
    expect(h.result.current.status).toBe('playing');
    await act(() => h.result.current.toggle());
    await settle();
    await act(() => h.result.current.toggle());
    await settle();
    expect(h.p.loaded[h.p.loaded.length - 1]).toBe('local:sb://song-files/b/audio/new.mp3');
    expect(h.result.current.status).toBe('playing');
  });

  it('the song deleted while it plays: it goes on, and Pause stops it', async () => {
    const h = await playing();
    h.rerender({ songs: SONGS.slice(1), currentId: 'r2' });
    await settle();
    expect(h.result.current.status).toBe('playing');
    act(() => h.result.current.pause());
    expect(h.p.snapshot().status).toBe('paused');
  });

  it('removed, then the band sets the playhead again (Sync here): what plays is not cut', async () => {
    const cue = { songId: 's1', zeroAt: Date.now(), leaderZeroAt: 1, clock: 'a' } as unknown as RegiaCue;
    const h = setup();
    act(() => h.result.current.turnOn());
    const p = withSeek(h.players[0]);
    h.rerender({ cue: { ...cue, songId: 'r1' } });
    await settle();
    expect(h.result.current.status).toBe('playing');
    h.rerender({ cue: { ...cue, songId: 'r1', zeroAt: cue.zeroAt - 1000 }, songs: bare });
    await settle();
    expect(p.stop).not.toHaveBeenCalled();
    expect(h.result.current.status).toBe('playing');
  });
});

describe('useStageRegia: the file taken off while its start is under way', () => {
  const NEW = 'sb://song-files/b/audio/new.mp3';
  const changed = (how: string) => [{ ...SONGS[0], audio: how === 'removed' ? undefined : NEW }, ...SONGS.slice(1)];
  const at = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  /** Counted in (by who leads: this device or another), three seconds before bar 1. */
  const counted = async () => {
    const h = setup();
    act(() => h.result.current.turnOn());
    const zero = performance.timeOrigin + performance.now() + 3_000;
    const cue = { songId: 'r1', zeroAt: zero, leaderZeroAt: zero, clock: 'c' };
    h.rerender({ cue });
    const p = withSeek(h.players[0]);
    await at(500);
    expect(p.play).not.toHaveBeenCalled();
    return { ...h, p, cue };
  };

  it.each(['removed', 'replaced'])('%s during the count-in: the counted song still sounds', async (how) => {
    const h = await counted();
    h.rerender({ cue: h.cue, songs: changed(how) });
    await at(4_000);
    expect(h.p.play).toHaveBeenCalledTimes(1);
    expect(h.p.loaded).toEqual([FILE]);
    expect(h.result.current.status).toBe('playing');
    expect(h.result.current.error).toBeNull();
  });

  // A new count takes the song's file as it is now; only the start already counted keeps the one it began with.
  const again = (cue: RegiaCue) => ({ ...cue, zeroAt: cue.zeroAt + 1_000, leaderZeroAt: cue.zeroAt + 1_000 });

  it('counted again with the new file on this device: the new one', async () => {
    cachedMock.mockResolvedValue(new Set([NEW]));
    const h = await counted();
    h.rerender({ cue: h.cue, songs: changed('replaced') });
    await at(100);
    h.rerender({ cue: again(h.cue), songs: changed('replaced') });
    await at(5_000);
    expect(h.p.loaded).toEqual([FILE, `local:${NEW}`]);
    expect(h.result.current.status).toBe('playing');
  });

  it('counted again before the new file is on this device: the one loaded sounds', async () => {
    downloadMock.mockImplementation(() => new Promise(() => {}));
    const h = await counted();
    h.rerender({ cue: h.cue, songs: changed('replaced') });
    await at(100);
    h.rerender({ cue: again(h.cue), songs: changed('replaced') });
    await at(5_000);
    expect(h.p.loaded).toEqual([FILE]);
    expect(h.result.current.status).toBe('playing');
  });

  it('counted again while the old one is still loading: the new one is asked for', async () => {
    const h = setup();
    act(() => h.result.current.turnOn());
    const load = h.players[0].load;
    // The old file never comes down.
    h.players[0].load = vi.fn(async (...a: Parameters<typeof load>) => (a[0] === FILE ? new Promise<boolean>(() => {}) : load(...a)));
    const zero = performance.timeOrigin + performance.now() + 3_000;
    const cue = { songId: 'r1', zeroAt: zero, leaderZeroAt: zero, clock: 'c' };
    h.rerender({ cue });
    withSeek(h.players[0]);
    await at(100);
    h.rerender({ cue, songs: changed('replaced') });
    await at(100);
    h.rerender({ cue: again(cue), songs: changed('replaced') });
    await at(5_000);
    expect(h.players[0].loaded).toEqual([`local:${NEW}`]);
    expect(h.result.current.status).toBe('playing');
  });

  it('counted again after the file was removed: the band has its count alone', async () => {
    const h = await counted();
    h.rerender({ cue: h.cue, songs: changed('removed') });
    await at(100);
    h.rerender({ cue: again(h.cue), songs: changed('removed') });
    await at(5_000);
    expect(h.p.play).not.toHaveBeenCalled();
  });

  it.each(['removed', 'replaced'])('%s while the file is still loading after Play: it sounds', async (how) => {
    const h = setup();
    act(() => h.result.current.turnOn());
    const load = h.players[0].load;
    let come = () => {};
    h.players[0].load = vi.fn(async (...a: Parameters<typeof load>) => {
      await new Promise<void>((r) => (come = r));
      return load(...a);
    });
    act(() => void h.result.current.play(0));
    await at(100);
    h.rerender({ songs: changed(how) });
    await at(100);
    await act(async () => come());
    await at(100);
    expect(h.players[0].play).toHaveBeenCalledTimes(1);
    expect(h.players[0].loaded).toEqual([FILE]);
    expect(h.result.current.status).toBe('playing');
  });

  it('removed during the count-in, then Stop: Play does not send it again', async () => {
    const h = await counted();
    h.rerender({ cue: h.cue, songs: changed('removed') });
    await at(100);
    await act(() => h.result.current.stop());
    h.rerender({ cue: null, songs: changed('removed') });
    await at(5_000);
    vi.mocked(h.p.play).mockClear();
    await act(() => h.result.current.toggle());
    await at(100);
    expect(h.p.play).not.toHaveBeenCalled();
    expect(h.result.current.error).toMatchObject({ kind: 'no-audio' });
  });
});

describe('useStageRegia: a recording of 0 seconds', () => {
  it('Play says there is nothing to hear in it', async () => {
    const h = setup();
    act(() => h.result.current.turnOn());
    const snap = h.players[0].snapshot;
    h.players[0].snapshot = () => ({ ...snap(), empty: true });
    await act(() => h.result.current.play(0));
    await settle();
    expect(h.players[0].play).not.toHaveBeenCalled();
    expect(h.result.current.error).toMatchObject({ kind: 'load', reason: 'empty' });
  });
});
