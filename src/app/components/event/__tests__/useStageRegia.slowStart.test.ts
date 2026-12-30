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


// Counted in on Android the track was heard a moment after the one (Antonio's Samsung, 12-29): the file is told to
// play that much before it. An iPhone or iPad is left as it was.
const android = 'Mozilla/5.0 (Linux; Android 15; SM-S931U) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36';
const ipad = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15';
const agent = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);

async function countedIn() {
  outputMock.mockResolvedValue({ kind: 'speaker', name: '' });
  localStorage.setItem('bw.trackStarts', JSON.stringify({ 'speaker:': [150, 150] }));
  const h = setup();
  act(() => h.result.current.turnOn());
  const p = Object.assign(h.players[0], { seek: vi.fn(), source: () => 'local:x' });
  await act(async () => {});
  const zero = Date.now() + 3000;
  const toldAt: number[] = [];
  vi.mocked(p.play).mockImplementation(async () => {
    toldAt.push(Date.now() - zero);
    return true;
  });
  h.rerender({ cue: { songId: 'r1', zeroAt: zero, leaderZeroAt: zero, clock: 'c' } });
  await act(() => vi.advanceTimersByTimeAsync(4000));
  return { toldAt, p };
}

describe('a count-in and the file behind it', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] }));
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('on Android is told to play before the one by the time its sound takes to come out', async () => {
    agent(android);
    const { toldAt, p } = await countedIn();
    expect(toldAt).toHaveLength(1);
    expect(toldAt[0]).toBeGreaterThanOrEqual(-160);
    expect(toldAt[0]).toBeLessThanOrEqual(-140);
    expect(p.play).toHaveBeenCalledWith(150);
  });

  it('on an iPad is told to play on the one, as before', async () => {
    agent(ipad);
    const { toldAt, p } = await countedIn();
    expect(toldAt[0]).toBeGreaterThanOrEqual(-10);
    expect(toldAt[0]).toBeLessThanOrEqual(10);
    expect(p.play).toHaveBeenCalledWith();
  });
});
