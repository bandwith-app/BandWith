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


// Live v2, plan L4: the Regia's file plays on the shared playhead (one Play for the band).
// Fake timers, performance.now() included: the moments are exact and nothing waits for real
// (a real 120 ms lead was flaky on a loaded machine: the load alone could take longer).
const clock = () => performance.timeOrigin + performance.now();
const cueAt = (zeroAt: number, songId = 'r1'): RegiaCue => ({ songId, zeroAt, leaderZeroAt: zeroAt + 300, clock: 'leader-phone' });
const withSeek = (p: ReturnType<typeof fakePlayer>) => Object.assign(p, { seek: vi.fn((ms: number) => p.set({ positionMs: ms })) });
/** Moves the fake clock (and runs the timers and promises due by then). */
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const seeks = (p: ReturnType<typeof withSeek>) => (p.seek as ReturnType<typeof vi.fn>).mock.calls.map(([ms]) => ms as number);

describe('useStageRegia v2: the file follows the shared playhead', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('a cue ahead: the file loads, waits for the moment, plays from 0; the band gets the shared-clock position', async () => {
    const { result, rerender, players, send } = setup();
    act(() => result.current.turnOn());
    const zero = clock() + 120;
    rerender({ cue: cueAt(zero) });
    const p = withSeek(players[0]);
    // Loaded, and waiting for the moment.
    await advance(100);
    expect(p.loaded[0]).toContain('1.mp3');
    expect(p.play).not.toHaveBeenCalled();
    // The moment: from the top.
    await advance(20);
    expect(p.play).toHaveBeenCalledTimes(1);
    expect(clock()).toBe(zero);
    expect(seeks(p)).toEqual([0]);
    await advance(0);
    expect(send.mock.calls.some(([s]) => s.playing && s.zeroAt === zero + 300 && s.clock === 'leader-phone')).toBe(true);
  });

  // Owner, Dec 22: resumed from the middle of a song in a rehearsal.
  it('Resume: silent during the count-in, already at its bar, and plays from there on the beat', async () => {
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    const bar = clock() + 3_000;
    // The bar is 40 s into the file.
    rerender({ cue: { ...cueAt(bar - 40_000), startAt: bar } });
    const p = withSeek(players[0]);
    await advance(2_990);
    expect(p.play).not.toHaveBeenCalled();
    expect(seeks(p)).toEqual([40_000]);
    await advance(10);
    expect(p.play).toHaveBeenCalledTimes(1);
    expect(seeks(p).slice(-1)).toEqual([40_000]);
  });

  it('Resume heard before its count-in (this device just opened Live): silent again until its bar', async () => {
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    const bar = clock() + 3_000;
    rerender({ cue: cueAt(bar - 40_000) });
    const p = withSeek(players[0]);
    await advance(200);
    expect(p.play).toHaveBeenCalledTimes(1);
    rerender({ cue: { ...cueAt(bar - 40_000), startAt: bar } });
    await advance(100);
    expect(p.snapshot().status).not.toBe('playing');
    await advance(2_690);
    expect(p.play).toHaveBeenCalledTimes(1);
    await advance(10);
    expect(p.play).toHaveBeenCalledTimes(2);
    expect(seeks(p).slice(-1)).toEqual([40_000]);
    // The count-in is over and gone: it plays on.
    rerender({ cue: cueAt(bar - 40_000) });
    await advance(1_000);
    expect(p.play).toHaveBeenCalledTimes(2);
    expect(p.snapshot().status).toBe('playing');
  });

  // Second read, Dec 26: removed by mistake and added again while the band plays it.
  it('its song put back in the setlist on a new row: the file goes on, not loaded nor started again', async () => {
    const { result, rerender, players, send } = setup();
    act(() => result.current.turnOn());
    const zero = clock() - 10_000;
    rerender({ cue: cueAt(zero) });
    const p = withSeek(players[0]);
    await advance(100);
    expect(p.snapshot().status).toBe('playing');
    const rows = { songs: [{ ...SONGS[0], id: 'r9' }, ...SONGS.slice(1)], currentId: 'r9', putBack: { from: 'r1', to: 'r9' } };
    rerender({ ...rows, cue: cueAt(zero, 'r9') });
    await advance(1_000);
    expect(p.play).toHaveBeenCalledTimes(1);
    expect(p.loaded).toHaveLength(1);
    expect(p.stop).not.toHaveBeenCalled();
    expect(result.current.loadedId).toBe('r9');
    expect(send.mock.calls.slice(-1)[0][0]).toMatchObject({ songId: 'r9', playing: true });
    // The playhead stops: so does the file.
    rerender({ ...rows, cue: null });
    await advance(0);
    expect(p.stop).toHaveBeenCalledTimes(1);
  });

  it('put back while its file still waits for the count: it starts once, on its beat', async () => {
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    const zero = clock() + 500;
    rerender({ cue: cueAt(zero) });
    const p = withSeek(players[0]);
    await advance(100);
    rerender({ songs: [{ ...SONGS[0], id: 'r9' }, ...SONGS.slice(1)], currentId: 'r9', putBack: { from: 'r1', to: 'r9' }, cue: cueAt(zero, 'r9') });
    await advance(399);
    expect(p.play).not.toHaveBeenCalled();
    await advance(1_000);
    expect(p.play).toHaveBeenCalledTimes(1);
    expect(p.loaded).toHaveLength(1);
  });

  it('turned off and on again while the song plays: the file comes back in at its place', async () => {
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    rerender({ cue: cueAt(clock() - 10_000) });
    await advance(100);
    expect(players[0].play).toHaveBeenCalledTimes(1);
    act(() => result.current.turnOff());
    await advance(1_000);
    act(() => result.current.turnOn());
    await advance(200);
    expect(players.length).toBe(2);
    expect(players[1].play).toHaveBeenCalledTimes(1);
  });

  it('taken by another device, taken back while the song plays: the file comes back in too', async () => {
    const { result, rerender, players, bridge } = setup();
    act(() => result.current.turnOn());
    rerender({ cue: cueAt(clock() - 10_000) });
    await advance(100);
    act(() => bridge.current.receive?.(remote()));
    await advance(1_000);
    expect(result.current.on).toBe(false);
    act(() => result.current.turnOn());
    await advance(200);
    expect(players[1].play).toHaveBeenCalledTimes(1);
  });

  it('Resume stopped during its count-in: the file never starts', async () => {
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    const bar = clock() + 3_000;
    rerender({ cue: { ...cueAt(bar - 40_000), startAt: bar } });
    const p = withSeek(players[0]);
    await advance(1_000);
    rerender({ cue: null });
    await advance(5_000);
    expect(p.play).not.toHaveBeenCalled();
  });

  it('a cue already past (this device joined late): plays now, from where the song is', async () => {
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    rerender({ cue: cueAt(clock() - 5_000) });
    const p = withSeek(players[0]);
    await advance(0);
    expect(p.play).toHaveBeenCalled();
    expect(seeks(p)).toEqual([5_000]);
  });

  it('Sync here moves the cue: the playing file jumps back on the playhead', async () => {
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    const zero = clock() - 10_000;
    rerender({ cue: cueAt(zero) });
    const p = withSeek(players[0]);
    await advance(0);
    expect(p.play).toHaveBeenCalledTimes(1);
    // The leader syncs 4 s later in the song.
    rerender({ cue: cueAt(zero - 4_000) });
    await advance(0);
    expect(seeks(p)).toEqual([10_000, 14_000]);
    expect(p.play).toHaveBeenCalledTimes(1);
  });

  // Its bar 1 and its tempo are the new recording's: the old file, started with the count, plays off the band.
  it('only the previous recording is here: it never starts with the count, by hand it plays; once the new one comes, that one follows', async () => {
    const OLD = { url: 'local:before', local: true, previous: true };
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    playableMock.mockResolvedValue(OLD);
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    const zero = clock() + 500;
    rerender({ cue: cueAt(zero) });
    const p = withSeek(players[0]);
    await advance(6_000);
    expect(p.play).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ previous: 'offline', previousHeld: true, error: null, loadedId: 'r1' });
    // By hand: from its top, and a Sync here doesn't move it.
    await act(async () => void (await result.current.toggle()));
    expect(p.play).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ previous: 'offline', previousHeld: false });
    rerender({ cue: cueAt(zero - 4_000) });
    await advance(0);
    expect(seeks(p)).toEqual([]);
    // Counted in again from the top while it plays: silent once more.
    rerender({ cue: cueAt(clock() + 500) });
    await advance(2_000);
    expect(p.snapshot().status).not.toBe('playing');
    expect(p.play).toHaveBeenCalledTimes(1);
    expect(result.current.previousHeld).toBe(true);
    // Stopped, back online, played again: the new one, on the playhead.
    rerender({ cue: null });
    await advance(0);
    online.mockRestore();
    playableMock.mockImplementation(async (ref: string) => ({ url: `local:${ref}`, local: true }));
    rerender({ cue: cueAt(clock() + 100) });
    await advance(200);
    expect(p.loaded.slice(-1)[0]).toContain('1.mp3');
    expect(p.play).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({ previous: null, previousHeld: false });
  });

  it('held, then the row’s own Play: it plays, and the card doesn’t say it is held any more', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    playableMock.mockResolvedValue({ url: 'local:before', local: true, previous: true });
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    rerender({ cue: cueAt(clock() + 500) });
    const p = withSeek(players[0]);
    await advance(6_000);
    expect(result.current).toMatchObject({ previous: 'offline', previousHeld: true });
    await act(async () => void (await result.current.play(0)));
    expect(p.play).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ previous: 'offline', previousHeld: false, status: 'playing' });
    online.mockRestore();
  });

  it('the playhead stops: the file stops', async () => {
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    rerender({ cue: cueAt(clock() - 1_000) });
    const p = withSeek(players[0]);
    await advance(0);
    expect(p.play).toHaveBeenCalled();
    rerender({ cue: null });
    await advance(0);
    expect(p.stop).toHaveBeenCalled();
  });

  it.each([0, 200, 1_500])('the leader moved the band by mistake and undid it %i ms later: the file comes back in at its place', async (ms) => {
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    const cue = cueAt(clock() - 10_000);
    rerender({ cue });
    const p = withSeek(players[0]);
    await advance(0);
    rerender({ cue: null });
    await advance(ms);
    rerender({ cue });
    await advance(600);
    expect(p.snapshot().status).toBe('playing');
    expect(seeks(p)).toEqual([10_000, 10_000 + ms]);
  });

  it('a song with no file: nothing plays, no error card', async () => {
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    rerender({ cue: cueAt(clock(), 'r3') });
    await advance(1_000);
    expect(players[0].play).not.toHaveBeenCalled();
    expect(result.current.error).toBeNull();
  });

  it('not the Regia: a cue does nothing', async () => {
    const { rerender, createPlayer } = setup();
    rerender({ cue: cueAt(clock()) });
    await advance(1_000);
    expect(createPlayer).not.toHaveBeenCalled();
  });
});
