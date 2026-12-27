import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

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

import { useStageRegia, type RegiaSong } from '../useStageRegia';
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

describe('useStageRegia (stage manager mode)', () => {
  it('a member never gets a player or any audio, and sees what the Regia plays', () => {
    const { result, bridge, createPlayer } = setup({ isAdmin: false });
    expect(result.current.available).toBe(false);
    act(() => result.current.turnOn());
    expect(createPlayer).not.toHaveBeenCalled();
    expect(cachedMock).not.toHaveBeenCalled();
    act(() => bridge.current.receive?.(remote()));
    expect(result.current.nowPlaying?.state).toMatchObject({ songId: 'r2', playing: true, positionMs: 12_000 });
    // The Regia left the channel: nothing plays any more.
    act(() => bridge.current.left?.('other'));
    expect(result.current.nowPlaying).toBeNull();
  });

  it('turning it on downloads tonight’s audio and tells the band', async () => {
    const { result, send, createPlayer } = setup();
    act(() => result.current.turnOn());
    expect(createPlayer).toHaveBeenCalledTimes(1);
    expect(stopPlayerMock).toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ on: true, from: 'me', name: 'Anna' }));
    await waitFor(() => expect(result.current.readiness).toEqual({ withAudio: 2, ready: 2, missing: 0, noAudio: 1 }));
    expect(downloadMock).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem('bw-regia:gig-1')).toBe('1');
  });

  it('Play on a song: everyone moves to it and its audio plays here only', async () => {
    const { result, send, select, players } = setup();
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.play(1);
    });
    expect(select).toHaveBeenCalledWith(1);
    expect(players[0].loaded).toEqual(['local:sb://song-files/b/audio/2.mp3']);
    expect(result.current.status).toBe('playing');
    await waitFor(() =>
      expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ on: true, songId: 'r2', title: 'Azzurro', playing: true })),
    );
  });

  // Codex audit 12-17 (03 #1): the stage manager on standby (an admin leads) kept the Regia's
  // Play: song B's file went to the mixer while the band stayed on song A (the select was only a
  // peek on that phone). Playing moves the band, so it needs the lead: asked first, played once led.
  it('the lead taken for a Play without the count-in: still without it', async () => {
    const { result, select, rerender } = setup({ leads: false });
    act(() => result.current.turnOn());
    const startWith = vi.fn((_i: number) => true);
    result.current.startWith.current = startWith;
    await act(async () => void (await result.current.play(1, true)));
    await act(async () => rerender({ leads: true }));
    expect(startWith).not.toHaveBeenCalled();
    await waitFor(() => expect(select).toHaveBeenCalledWith(1));
  });

  it('the lead taken: what waited starts as Live starts a song, and by its row, wherever it is now', async () => {
    const { result, select, players, rerender } = setup({ leads: false });
    act(() => result.current.turnOn());
    const startWith = vi.fn((_i: number) => true);
    result.current.startWith.current = startWith;
    await act(async () => void (await result.current.play(1)));
    expect(result.current.leadAsk).toBe(1);
    await act(async () => rerender({ leads: true, songs: [SONGS[1], SONGS[0], ...SONGS.slice(2)] }));
    expect(startWith).toHaveBeenCalledTimes(1);
    expect(startWith).toHaveBeenCalledWith(0);
    expect(select).not.toHaveBeenCalled();
    expect(players[0]?.play ?? vi.fn()).not.toHaveBeenCalled();
  });

  it('on standby, Play asks for the lead first, plays nothing, and plays once this phone leads', async () => {
    const { result, select, players, rerender } = setup({ leads: false });
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.play(1);
    });
    expect(select).not.toHaveBeenCalled();
    expect(players[0]?.loaded ?? []).toEqual([]);
    expect(result.current.leadAsk).toBe(1);
    // Cancel: nothing waits.
    act(() => result.current.cancelLeadAsk());
    expect(result.current.leadAsk).toBeNull();
    // Play again, the lead taken: song 2 plays and the band moves to it.
    await act(async () => {
      await result.current.play(1);
    });
    expect(result.current.leadAsk).toBe(1);
    await act(async () => {
      rerender({ leads: true });
    });
    await waitFor(() => expect(select).toHaveBeenCalledWith(1));
    await waitFor(() => expect(players[0].loaded).toEqual(['local:sb://song-files/b/audio/2.mp3']));
    expect(result.current.leadAsk).toBeNull();
  });

  it('on standby, play/pause asks too; pausing a file already playing never does', async () => {
    const { result, select, rerender } = setup();
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.play(0);
    });
    expect(result.current.status).toBe('playing');
    rerender({ leads: false });
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.status).toBe('paused');
    expect(result.current.leadAsk).toBeNull();
    select.mockClear();
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.status).toBe('paused');
    expect(result.current.leadAsk).toBe(0);
  });

  it('a late arrival gets where the song is right now', async () => {
    const { result, bridge: br, players } = setup();
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.play(0);
    });
    act(() => players[0].set({ positionMs: 42_000 }));
    expect(br.current.latest?.()).toMatchObject({ on: true, songId: 'r1', playing: true, positionMs: 42_000 });
  });

  it('a song with no audio still moves the band, nothing plays', async () => {
    const { result, select, players } = setup();
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.play(2);
    });
    expect(select).toHaveBeenCalledWith(2);
    expect(players[0].loaded).toEqual([]);
    expect(result.current.status).not.toBe('playing');
  });

  it('shows each song’s download: queued, its progress, then ready', async () => {
    let finish!: () => void;
    downloadMock.mockImplementation(async (ref: string, onProgress?: (p: number | null) => void) => {
      if (ref.endsWith('1.mp3')) {
        onProgress?.(0.4);
        await new Promise<void>((r) => (finish = r));
      }
      return { ok: true };
    });
    const { result } = setup();
    act(() => result.current.turnOn());
    await waitFor(() => expect(result.current.audio['sb://song-files/b/audio/1.mp3']).toEqual({ state: 'downloading', progress: 0.4 }));
    expect(result.current.audio['sb://song-files/b/audio/2.mp3']).toEqual({ state: 'queued' });
    expect(result.current.downloading).toEqual({ done: 0, total: 2, progress: 0.2 });
    await act(async () => finish());
    await waitFor(() => expect(result.current.downloading).toBeNull());
    expect(result.current.audio['sb://song-files/b/audio/2.mp3']).toEqual({ state: 'ready' });
    expect(result.current.readiness.ready).toBe(2);
  });

  it('a song that can’t be downloaded says why, and Try again downloads it again', async () => {
    downloadMock.mockImplementation(async (ref: string) => (ref.endsWith('2.mp3') ? { ok: false, reason: 'link' } : { ok: true }));
    const { result } = setup();
    act(() => result.current.turnOn());
    await waitFor(() => expect(result.current.audio['sb://song-files/b/audio/2.mp3']).toEqual({ state: 'failed', reason: 'link' }));
    expect(result.current.failed).toEqual([{ title: 'Azzurro', reason: 'link' }]);
    downloadMock.mockResolvedValue({ ok: true });
    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.failed).toEqual([]);
    expect(result.current.readiness.ready).toBe(2);
  });

  it('nothing comes down from the link (a weak signal): the recording before it plays, asked for by the song itself', async () => {
    playableMock.mockImplementation(async (ref: string, _song: string, noAnswer?: boolean) => (noAnswer ? { url: 'local:before', local: true } : { url: `https://x/${ref}`, local: false }));
    const { result, players } = setup();
    act(() => result.current.turnOn());
    players[0].load = vi.fn(async (url: string) => (players[0].loaded.push(url), url === 'local:before'));
    await act(async () => {
      await result.current.play(1);
    });
    expect(players[0].loaded).toEqual(['https://x/sb://song-files/b/audio/2.mp3', 'local:before']);
    expect(playableMock.mock.calls.map((c) => c.slice(1))).toEqual([['s2'], ['s2', true]]);
    expect(result.current.error).toBeNull();
  });

  it('Play on a song whose link gives no audio: it says which song, why and what to do', async () => {
    downloadMock.mockImplementation(async (ref: string) => (ref.endsWith('2.mp3') ? { ok: false, reason: 'link' } : { ok: true }));
    playableMock.mockImplementation(async (ref: string) => ({ url: `https://x/${ref}`, local: false }));
    const { result, players } = setup();
    act(() => result.current.turnOn());
    await waitFor(() => expect(result.current.failed).toHaveLength(1));
    players[0].load = vi.fn(async () => false);
    await act(async () => {
      await result.current.play(1);
    });
    expect(result.current.error).toEqual({ kind: 'load', title: 'Azzurro', reason: 'link' });
    // The card shows the song that failed, not the one before it.
    expect(result.current.loadedId).toBe('r2');
  });

  it('what went wrong is said until the band goes on', async () => {
    const { result, rerender } = setup();
    act(() => result.current.turnOn());
    rerender({ currentId: 'r3' });
    await act(async () => {
      await result.current.play(2);
    });
    expect(result.current.error).toEqual({ kind: 'no-audio', title: 'Senza audio' });
    rerender({ currentId: 'r3' });
    expect(result.current.error).not.toBeNull();
    rerender({ currentId: 'r1' });
    expect(result.current.error).toBeNull();
  });

  it('…or until it is no longer so: its audio is here, or the signal is back', async () => {
    const { result, rerender } = setup();
    act(() => result.current.turnOn());
    rerender({ currentId: 'r3' });
    await act(async () => {
      await result.current.play(2);
    });
    rerender({ currentId: 'r3', songs: [SONGS[0], SONGS[1], { ...SONGS[2], audio: 'sb://song-files/b/audio/3.mp3' }] });
    expect(result.current.error).toBeNull();
  });

  describe('a recording the band replaced, and the new one doesn’t come', () => {
    const OLD = { url: 'local:before', local: true, previous: true };
    const link = (ref: string) => ({ url: `https://x/${ref}`, local: false });
    const start = async (over: Parameters<typeof setup>[0] = {}) => {
      const all = setup(over);
      act(() => all.result.current.turnOn());
      await waitFor(() => expect(all.result.current.checking).toBe(false));
      return all;
    };
    beforeEach(() => void downloadMock.mockResolvedValue({ ok: false, reason: 'link' }));
    afterEach(() => void vi.useRealTimers());

    it('the server refuses it: the one before plays, and the card knows why', async () => {
      playableMock.mockImplementation(async (ref: string, _song: string, noAnswer?: boolean) => (noAnswer ? OLD : link(ref)));
      const { result, players } = await start();
      players[0].load = vi.fn(async (url: string) => (url === OLD.url ? (players[0].set({ status: 'ready' }), true) : false));
      await act(async () => void (await result.current.play(0)));
      expect(result.current.error).toBeNull();
      expect(result.current.previous).toBe('refused');
      expect(result.current.status).toBe('playing');
      // The next song has its own: nothing to say about it.
      playableMock.mockImplementation(async (ref: string) => ({ url: `local:${ref}`, local: true }));
      players[0].load = vi.fn(async () => (players[0].set({ status: 'ready' }), true));
      await act(async () => void (await result.current.play(1)));
      expect(result.current.previous).toBeNull();
    });

    it('it hangs: 4 seconds in all, then the one before; the late answer never takes over', async () => {
      let answer!: (v: unknown) => void;
      playableMock.mockImplementation((_ref: string, _song: string, noAnswer?: boolean) => (noAnswer ? Promise.resolve(OLD) : new Promise((r) => (answer = r))));
      const { result, players } = await start();
      vi.useFakeTimers();
      let playing!: Promise<void>;
      act(() => void (playing = result.current.play(0)));
      await act(async () => void (await vi.advanceTimersByTimeAsync(3900)));
      expect(players[0].loaded).toEqual([]);
      await act(async () => void (await vi.advanceTimersByTimeAsync(200)));
      await act(async () => void (await playing));
      expect(players[0].loaded).toEqual([OLD.url]);
      expect(result.current.previous).toBe('slow');
      await act(async () => {
        answer(link('late'));
        await vi.advanceTimersByTimeAsync(20_000);
      });
      expect(players[0].loaded).toEqual([OLD.url]);
      expect(result.current).toMatchObject({ status: 'playing', previous: 'slow', error: null });
    });

    it('it hangs and there is none before it: after 10 seconds it says so, and Try again asks again', async () => {
      playableMock.mockImplementation((_ref: string, _song: string, noAnswer?: boolean) => (noAnswer ? Promise.resolve(null) : Promise.resolve(link('hangs'))));
      const { result, players } = await start();
      const real = players[0].load;
      players[0].load = vi.fn(() => (players[0].set({ status: 'loading' }), new Promise<boolean>(() => {})));
      vi.useFakeTimers();
      let playing!: Promise<void>;
      act(() => void (playing = result.current.play(0)));
      await act(async () => void (await vi.advanceTimersByTimeAsync(9900)));
      expect(result.current).toMatchObject({ error: null, status: 'loading' });
      await act(async () => void (await vi.advanceTimersByTimeAsync(200)));
      await act(async () => void (await playing));
      expect(result.current.error).toEqual({ kind: 'load', title: 'Volare', reason: 'slow' });
      expect(result.current.status).toBe('idle');
      players[0].load = real;
      await act(async () => void (await result.current.tryAgain()));
      expect(result.current).toMatchObject({ error: null, status: 'playing', loadedId: 'r1' });
    });

    it('no internet: the one before plays, and it says that', async () => {
      const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      playableMock.mockResolvedValue(OLD);
      const { result } = await start();
      await act(async () => void (await result.current.play(0)));
      expect(result.current.previous).toBe('offline');
      online.mockRestore();
    });
  });

  it('Play on a song still downloading (no copy yet, streaming refused): says to wait, not that the link is wrong', async () => {
    let finish!: () => void;
    downloadMock.mockImplementation(async () => {
      await new Promise<void>((r) => (finish = r));
      return { ok: true };
    });
    playableMock.mockImplementation(async (ref: string) => ({ url: `https://x/${ref}`, local: false }));
    const { result, players } = setup();
    act(() => result.current.turnOn());
    await waitFor(() => expect(result.current.audio['sb://song-files/b/audio/1.mp3']?.state).toBe('downloading'));
    players[0].load = vi.fn(async () => false);
    await act(async () => {
      await result.current.play(0);
    });
    expect(result.current.error).toEqual({ kind: 'load', title: 'Volare', reason: 'pending' });
    await act(async () => finish());
  });

  it('before the first check of the device, the audio counts as being checked', () => {
    cachedMock.mockImplementation(() => new Promise(() => {}));
    const { result } = setup();
    act(() => result.current.turnOn());
    expect(result.current.checking).toBe(true);
  });

  it('Play on a song with no audio says so (not a silent tap), and offers the next song with audio', async () => {
    const songs: RegiaSong[] = [{ id: 'r0', songId: 's0', title: '50’s Medley' }, ...SONGS];
    const { result } = setup({ songs, currentId: 'r0' });
    act(() => result.current.turnOn());
    expect(result.current.nextPlayable).toBe(1);
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.error).toEqual({ kind: 'no-audio', title: '50’s Medley' });
    expect(result.current.nextPlayable).toBe(1);
  });

  // Dec 26: with the song it played removed from the setlist, Play next went back to the first one.
  it('the song playing is removed: Play next starts from its old place, and from the band’s song once it is gone', async () => {
    const songs: RegiaSong[] = [1, 2, 3, 4].map((n) => ({ id: `r${n}`, songId: `s${n}`, title: `Song ${n}`, audio: `sb://song-files/b/audio/${n}.mp3` }));
    const { result, rerender } = setup();
    rerender({ songs, currentId: 'r2' });
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.play(1);
    });
    expect(result.current.status).toBe('playing');
    // Removed by someone: useStageLive keeps it in its place while the band is on it.
    expect([result.current.nextPlayable, result.current.nextIndex]).toEqual([2, 2]);
    // The band moves on by hand, so it is gone; its track goes on: next is the song they are on.
    rerender({ songs: [songs[0], songs[2], songs[3]], currentId: 'r3' });
    expect([result.current.nextPlayable, result.current.nextIndex]).toEqual([1, 1]);
  });

  it('another admin turning it on takes it over: the audio here stops', async () => {
    const { result, bridge: br, players } = setup();
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.play(0);
    });
    act(() => br.current.receive?.(remote()));
    expect(result.current.on).toBe(false);
    expect(players[0].disposed).toBe(true);
    expect(result.current.lostTo).toBe('Marco');
    expect(localStorage.getItem('bw-regia:gig-1')).toBeNull();
    // From now on this admin sees the other Regia like a member.
    expect(result.current.nowPlaying?.state.from).toBe('other');
  });

  it('knows when another admin already holds it (asked before taking over)', () => {
    const { result, bridge: br } = setup();
    act(() => br.current.receive?.(remote()));
    expect(result.current.heldBy).toBe('Marco');
    expect(br.current.latest?.()).toBeNull();
  });

  it('a song off the setlist is added right after the current one, then plays', async () => {
    saveMock.mockResolvedValue({
      error: null,
      previous: [],
      rows: [
        { id: 'r1', song_id: 's1', set_number: 1, position: 1 },
        { id: 'r9', song_id: 's9', set_number: 1, position: 2 },
        { id: 'r2', song_id: 's2', set_number: 1, position: 3 },
        { id: 'r3', song_id: 's3', set_number: 2, position: 4 },
      ],
    });
    const { result, jumpTo, players } = setup();
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.playExtra({ id: 's9', title: 'Nuova', audio: 'sb://song-files/b/audio/9.mp3' });
    });
    // One guarded save (188): the new song with no row yet, the others by row, over the order shown.
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(saveMock.mock.calls[0][0]).toBe('list-1');
    expect(saveMock.mock.calls[0][1]).toEqual([
      { id: 'r1', song_id: 's1', set_number: 1 },
      { song_id: 's9', set_number: 1 },
      { id: 'r2', song_id: 's2', set_number: 1 },
      { id: 'r3', song_id: 's3', set_number: 2 },
    ]);
    expect(saveMock.mock.calls[0][2]).toEqual({
      expected: {
        songs: [
          { id: 'r1', song_id: 's1', set_number: 1 },
          { id: 'r2', song_id: 's2', set_number: 1 },
          { id: 'r3', song_id: 's3', set_number: 2 },
        ],
      },
    });
    // The new row's id comes back from the save, then everyone jumps.
    expect(jumpTo).toHaveBeenCalledWith('r9', ['r1', 'r9', 'r2', 'r3'], expect.any(Array));
    expect(players[0].loaded).toEqual(['local:sb://song-files/b/audio/9.mp3']);
    // Asked for by the song, not by its new row: its previous recording is known by song.
    expect(playableMock).toHaveBeenLastCalledWith('sb://song-files/b/audio/9.mp3', 's9');
  });

  it('a song off the setlist: the save fails, nothing jumps or plays', async () => {
    saveMock.mockResolvedValue({ error: new Error('offline') });
    const { result, jumpTo, players } = setup();
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.playExtra({ id: 's9', title: 'Nuova', audio: 'sb://song-files/b/audio/9.mp3' });
    });
    expect(result.current.error).toEqual({ kind: 'insert' });
    expect(jumpTo).not.toHaveBeenCalled();
    expect(players[0]?.loaded ?? []).toEqual([]);
  });

  it('closing Stage mode stops the audio and tells the band', async () => {
    const { result, rerender, send, players } = setup();
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.play(0);
    });
    rerender({ open: false });
    expect(players[0].disposed).toBe(true);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ on: false, playing: false }));
  });

  it('audit 06 #7: Stage closed while a song’s link is still resolving: nothing loads or plays afterwards', async () => {
    let resolve!: (v: { url: string; local: boolean }) => void;
    playableMock.mockImplementation(() => new Promise((r) => (resolve = r)));
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    let pending!: Promise<boolean | undefined | void>;
    act(() => {
      pending = result.current.play(0);
    });
    rerender({ open: false });
    expect(players[0].disposed).toBe(true);
    await act(async () => {
      resolve({ url: 'https://signed/1.mp3', local: false });
      await pending;
    });
    expect(players[0].load).not.toHaveBeenCalled();
    expect(players[0].play).not.toHaveBeenCalled();
  });

  it('#296: Stage closed while a kept song is being opened: its in-memory copy is let go', async () => {
    let resolve!: (v: { url: string; local: boolean }) => void;
    playableMock.mockImplementation(() => new Promise((r) => (resolve = r)));
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    let pending!: Promise<boolean | undefined | void>;
    act(() => {
      pending = result.current.play(0);
    });
    rerender({ open: false });
    await act(async () => {
      resolve({ url: 'blob:http://localhost/1234', local: true });
      await pending;
    });
    expect(players[0].load).not.toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith('blob:http://localhost/1234');
    revoke.mockRestore();
  });

  it('audit 06 #7: taken over while a song loads: it never starts here', async () => {
    let loaded!: (ok: boolean) => void;
    const { result, bridge: br, players } = setup();
    act(() => result.current.turnOn());
    players[0].load = vi.fn(() => new Promise<boolean>((r) => (loaded = r)));
    let pending!: Promise<boolean | undefined | void>;
    act(() => {
      pending = result.current.play(0);
    });
    await waitFor(() => expect(players[0].load).toHaveBeenCalled());
    act(() => br.current.receive?.(remote()));
    await act(async () => {
      loaded(true);
      await pending;
    });
    expect(players[0].play).not.toHaveBeenCalled();
  });

  it('audit 06 #8: Next on a song with no audio, then Play: the previous song does not start again', async () => {
    const two: RegiaSong[] = [
      { id: 'r1', songId: 's1', setNumber: 1, title: 'Volare', audio: 'sb://song-files/b/audio/1.mp3' },
      { id: 'r2', songId: 's2', setNumber: 1, title: 'Senza audio' },
    ];
    const { result, rerender, players } = setup({ songs: two });
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.play(0);
    });
    expect(players[0].play).toHaveBeenCalledTimes(1);
    act(() => players[0].set({ status: 'ended' }));
    // Next: B (no audio): the band moves to it.
    await act(async () => {
      await result.current.play(1);
    });
    rerender({ songs: two, currentId: 'r2' });
    expect(result.current.error).toEqual({ kind: 'no-audio', title: 'Senza audio' });
    // Play: nothing goes to the mixer (A must not start again).
    await act(async () => {
      await result.current.toggle();
    });
    expect(players[0].play).toHaveBeenCalledTimes(1);
    expect(result.current.status).not.toBe('playing');
    expect(result.current.durationMs).toBeNull();
    expect(result.current.error).toEqual({ kind: 'no-audio', title: 'Senza audio' });
  });

  it('#296 round 3: A playing, B tapped twice before its file is there: B loads, A never plays under B’s title', async () => {
    const waiting: ((v: { url: string; local: boolean }) => void)[] = [];
    playableMock.mockImplementation(async (ref: string) =>
      ref.endsWith('/1.mp3') ? { url: 'https://signed/1.mp3', local: true } : new Promise((r) => waiting.push(r)),
    );
    const { result, players } = setup();
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.play(0);
    });
    expect(players[0].play).toHaveBeenCalledTimes(1);
    act(() => players[0].pause());
    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => {
      first = result.current.play(1);
    });
    act(() => {
      second = result.current.play(1);
    });
    // The second tap does not take A's file for B's.
    expect(players[0].play).toHaveBeenCalledTimes(1);
    await act(async () => {
      waiting.forEach((r) => r({ url: 'https://signed/2.mp3', local: true }));
      await first;
      await second;
    });
    expect(players[0].loaded.slice(-1)[0]).toBe('https://signed/2.mp3');
    expect(players[0].play).toHaveBeenCalledTimes(2);
  });

  it('#296 round 3: B tapped, then Play before B’s file is there: A does not start under B’s title', async () => {
    const waiting: ((v: { url: string; local: boolean }) => void)[] = [];
    playableMock.mockImplementation(async (ref: string) =>
      ref.endsWith('/1.mp3') ? { url: 'https://signed/1.mp3', local: true } : new Promise((r) => waiting.push(r)),
    );
    const { result, rerender, players } = setup();
    act(() => result.current.turnOn());
    await act(async () => {
      await result.current.play(0);
    });
    act(() => players[0].pause());
    act(() => {
      void result.current.play(1);
    });
    rerender({ currentId: 'r2' });
    act(() => {
      void result.current.toggle();
    });
    expect(players[0].play).toHaveBeenCalledTimes(1);
    await act(async () => {
      waiting.forEach((r) => r({ url: 'https://signed/2.mp3', local: true }));
    });
    expect(players[0].loaded.slice(-1)[0]).toBe('https://signed/2.mp3');
  });

  it('comes back as Regia after a restart, not playing', () => {
    localStorage.setItem('bw-regia:gig-1', '1');
    const { result, players } = setup();
    expect(result.current.on).toBe(true);
    expect(players[0].play).not.toHaveBeenCalled();
  });

  it('shows where the sound goes, and warns when the cable to the mixer comes out', async () => {
    const { result, rerender } = setup();
    act(() => result.current.turnOn());
    await waitFor(() => expect(result.current.output).toEqual({ kind: 'usb', name: 'USB-C to 3.5mm' }));
    expect(playbackMock).toHaveBeenCalledWith(true);
    expect(result.current.outputWarning).toBeNull();
    act(() => outputChange?.({ kind: 'speaker', name: 'Speaker' }));
    expect(result.current.outputWarning).toBe('speaker');
    act(() => outputChange?.({ kind: 'bluetooth', name: 'AirPods' }));
    expect(result.current.outputWarning).toBe('bluetooth');
    rerender({ open: false });
    expect(playbackMock).toHaveBeenLastCalledWith(false);
  });
});

describe('a file taken off the device elsewhere', () => {
  it('while the stage manager is on: it is no longer counted as here', async () => {
    cachedMock.mockResolvedValue(new Set([SONGS[0].audio, SONGS[1].audio]));
    const { result } = setup();
    act(() => result.current.turnOn());
    await waitFor(() => expect(result.current.cached.size).toBe(2));
    cachedMock.mockResolvedValue(new Set([SONGS[1].audio]));
    act(() => void window.dispatchEvent(new Event('bw:saved-audio')));
    await waitFor(() => expect([...result.current.cached]).toEqual([SONGS[1].audio]));
    expect(result.current.audio[SONGS[0].audio!]).toBeUndefined();
  });
});
