import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('@/lib/regiaAudio', async () => ({
  audioFailureFor: (await vi.importActual<typeof import('@/lib/regiaAudio')>('@/lib/regiaAudio')).audioFailureFor,
  audioSession: () => () => true,
  cachedAudio: async (refs: string[]) => new Set(refs),
  downloadAudio: async () => ({ ok: true }),
  playableUrl: async (ref: string) => ({ url: `file://${ref}`, local: true }),
  createRegiaPlayer: () => {
    throw new Error('the real player is never used in tests');
  },
}));
vi.mock('@/lib/services/songs', () => ({ replaceSetlistSongs: vi.fn() }));
let phone: ((e: { state: 'began' | 'ended'; resume: boolean }) => void) | null = null;
vi.mock('@/lib/audioOutput', async () => ({
  ...(await vi.importActual<typeof import('@/lib/audioOutput')>('@/lib/audioOutput')),
  currentAudioOutput: async () => null,
  setPlaybackSession: async () => {},
  onAudioOutputChange: () => () => {},
  onAudioInterruption: (fn: typeof phone) => {
    phone = fn;
    return () => {
      phone = null;
    };
  },
}));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'admin-1' }));
vi.mock('@/lib/audioPlayer', () => ({ stopPlayer: () => {} }));

import { useStageRegia, type RegiaCue, type RegiaSong } from '../useStageRegia';
import type { StageRegiaBridge } from '../useStageLive';
import type { RegiaPlayer, RegiaPlayerStatus } from '@/lib/regiaAudio';

const LENGTH = 180_000;
const now = () => performance.timeOrigin + performance.now();

/** The phone's player: its position runs with the clock, unless the system has the sound. */
function phonePlayer() {
  let status: RegiaPlayerStatus = 'idle';
  let taken = false;
  let base = 0;
  let since: number | null = null;
  let call = false;
  const subs = new Set<() => void>();
  const pos = () => base + (since == null ? 0 : now() - since);
  const emit = () => subs.forEach((f) => f());
  const halt = () => {
    base = pos();
    since = null;
  };
  const player = {
    load: vi.fn(async () => {
      status = 'ready';
      base = 0;
      since = null;
      emit();
      return true;
    }),
    play: vi.fn(async () => {
      if (call) {
        status = 'paused';
        emit();
        return false;
      }
      since = now();
      status = 'playing';
      taken = false;
      emit();
      return true;
    }),
    pause: vi.fn(() => {
      halt();
      status = 'paused';
      emit();
    }),
    seek: vi.fn((ms: number) => {
      base = ms;
      if (since != null) since = now();
    }),
    stop: vi.fn(async () => {
      halt();
      base = 0;
      status = 'ready';
      taken = false;
      emit();
    }),
    unload: vi.fn(() => {
      status = 'idle';
      base = 0;
      since = null;
      emit();
    }),
    snapshot: () => ({ status, positionMs: pos(), durationMs: status === 'idle' ? null : LENGTH, ...(taken ? { taken } : {}) }),
    subscribe: (f: () => void) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    dispose: vi.fn(),
    /** The system takes the sound. `event`: the page is told (a pause nobody asked for). */
    ring: (event = true) => {
      call = true;
      const was = status;
      halt();
      if (event && was === 'playing') {
        taken = true;
        status = 'paused';
        emit();
      }
    },
    hangUp: () => {
      call = false;
    },
    sounding: () => since != null,
    at: pos,
  };
  return player;
}

const SONGS: RegiaSong[] = [
  { id: 'r1', songId: 's1', title: 'Superstition', audio: 'sb://a/1.mp3' },
  { id: 'r2', songId: 's2', title: 'September', audio: 'sb://a/2.mp3' },
];
type P = Partial<Parameters<typeof useStageRegia>[0]>;

const setup = (first: P = {}) => {
  const bridge: { current: StageRegiaBridge } = { current: {} };
  const send = vi.fn();
  const player = phonePlayer();
  const hook = renderHook(
    (p: P) =>
      useStageRegia({ eventId: 'gig-1', setlistId: 'l1', open: true, isAdmin: true, myName: 'Anna', clientId: 'me', send, bridge, songs: SONGS, currentId: 'r1', select: vi.fn(), jumpTo: vi.fn(), createPlayer: () => player as unknown as RegiaPlayer, ...p }),
    { initialProps: first },
  );
  const last = () => send.mock.calls[send.mock.calls.length - 1][0] as { playing: boolean; positionMs: number; songId: string };
  return { ...hook, send, player, last };
};
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const cueAt = (songId: string, zeroAt: number): RegiaCue => ({ songId, zeroAt, leaderZeroAt: zeroAt, clock: 'me' });
const near = (got: number, want: number) => expect(Math.abs(got - want)).toBeLessThan(100);

/** The song counted in, its file playing on the band's playhead for 10 s. */
const playing = async () => {
  const s = setup();
  act(() => s.result.current.turnOn());
  await wait(0);
  const zero = now() + 100;
  s.rerender({ cue: cueAt('r1', zero) });
  await wait(10_100);
  expect(s.player.sounding()).toBe(true);
  near(s.player.at(), 10_000);
  return { ...s, zero };
};

describe('a call takes the stage manager’s sound', () => {
  beforeEach(() => {
    localStorage.clear();
    phone = null;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  });
  afterEach(() => vi.useRealTimers());

  it('a short call: the track comes back where the band is, by itself', async () => {
    const { result, player, zero, last } = await playing();
    act(() => player.ring());
    expect(result.current.silenced).toBe(true);
    await wait(8_000);
    // The song goes on for the band: nobody is told it paused.
    expect(last()).toMatchObject({ playing: true, songId: 'r1' });
    near(result.current.positionMs, 18_000);
    player.hangUp();
    await act(async () => phone?.({ state: 'ended', resume: true }));
    expect(player.sounding()).toBe(true);
    near(player.at(), now() - zero);
    expect(result.current.silenced).toBe(false);
  });

  it('a call past the end of the song: silent, and the song is over', async () => {
    const { result, player, last } = await playing();
    act(() => player.ring());
    await wait(LENGTH);
    expect(result.current.silenced).toBe(false);
    expect(result.current.status).toBe('ended');
    expect(last().playing).toBe(false);
    player.hangUp();
    await act(async () => phone?.({ state: 'ended', resume: true }));
    await wait(1000);
    expect(player.sounding()).toBe(false);
  });

  it('two calls in a row: back in place after each', async () => {
    const { player, zero } = await playing();
    for (const ms of [4_000, 9_000]) {
      act(() => player.ring());
      await wait(ms);
      expect(player.sounding()).toBe(false);
      player.hangUp();
      await act(async () => phone?.({ state: 'ended', resume: true }));
      await wait(500);
      expect(player.sounding()).toBe(true);
      near(player.at(), now() - zero);
    }
  });

  it('a call during the count: the track comes in late, in place', async () => {
    const s = setup();
    act(() => s.result.current.turnOn());
    await wait(0);
    const zero = now() + 2_000;
    s.rerender({ cue: cueAt('r1', zero) });
    await wait(1_000);
    act(() => {
      phone?.({ state: 'began', resume: false });
      s.player.ring();
    });
    await wait(3_000);
    expect(s.player.sounding()).toBe(false);
    expect(s.result.current.silenced).toBe(true);
    s.player.hangUp();
    await act(async () => phone?.({ state: 'ended', resume: true }));
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), now() - zero);
  });

  it('the leader stops during the call: silent after it', async () => {
    const { result, player, rerender } = await playing();
    act(() => player.ring());
    await wait(3_000);
    rerender({ cue: null });
    await wait(0);
    expect(result.current.silenced).toBe(false);
    player.hangUp();
    await act(async () => phone?.({ state: 'ended', resume: true }));
    await wait(1_000);
    expect(player.sounding()).toBe(false);
  });

  it('the band goes on to the next song during the call: that one plays, in its place', async () => {
    const { player, rerender } = await playing();
    act(() => player.ring());
    await wait(3_000);
    const zero = now() + 200;
    rerender({ currentId: 'r2', cue: cueAt('r2', zero) });
    await wait(5_000);
    player.hangUp();
    await act(async () => phone?.({ state: 'ended', resume: true }));
    expect(player.load).toHaveBeenLastCalledWith('file://sb://a/2.mp3');
    expect(player.sounding()).toBe(true);
    near(player.at(), now() - zero);
  });

  it('no signal: the band’s place is on this device too', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { player, zero } = await playing();
    act(() => player.ring());
    await wait(6_000);
    player.hangUp();
    await act(async () => phone?.({ state: 'ended', resume: true }));
    near(player.at(), now() - zero);
    expect(player.sounding()).toBe(true);
    online.mockRestore();
  });

  it('nothing says the sound was taken: a player that stands still while it should play is the sign', async () => {
    const { result, player, zero } = await playing();
    act(() => player.ring(false));
    await wait(1_000);
    expect(result.current.silenced).toBe(false);
    await wait(1_500);
    expect(result.current.silenced).toBe(true);
    player.hangUp();
    // The app is seen again: tried by itself.
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(player.sounding()).toBe(true);
    near(player.at(), now() - zero);
    expect(result.current.silenced).toBe(false);
  });

  it('it can’t go on by itself: one tap, back in sync', async () => {
    const { result, player, zero } = await playing();
    act(() => player.ring());
    await wait(4_000);
    // Still in the call: tapped too early, it stays as it is.
    await act(async () => void (await result.current.backInSync()));
    expect(result.current.silenced).toBe(true);
    player.hangUp();
    await wait(2_000);
    expect(player.sounding()).toBe(false);
    await act(async () => void (await result.current.toggle()));
    expect(player.sounding()).toBe(true);
    near(player.at(), now() - zero);
    expect(result.current.silenced).toBe(false);
  });

  it('the system starts it again itself (Android), behind the band: moved to its place', async () => {
    const { result, player, zero } = await playing();
    act(() => player.ring());
    await wait(5_000);
    player.hangUp();
    await act(async () => void (await player.play()));
    near(player.at(), now() - zero);
    expect(result.current.silenced).toBe(false);
  });

  it('played by hand, with no playhead: the song went on meanwhile', async () => {
    const { result, player } = setup();
    act(() => result.current.turnOn());
    await wait(0);
    await act(async () => void (await result.current.play(0)));
    await wait(10_000);
    act(() => player.ring());
    await wait(5_000);
    player.hangUp();
    await act(async () => phone?.({ state: 'ended', resume: true }));
    near(player.at(), 15_000);
    expect(player.sounding()).toBe(true);
  });

  it('paused by hand is a pause: a call after it starts nothing', async () => {
    const { result, player, last } = await playing();
    await act(async () => void (await result.current.toggle()));
    expect(last().playing).toBe(false);
    act(() => player.ring());
    player.hangUp();
    await act(async () => phone?.({ state: 'ended', resume: true }));
    await wait(5_000);
    expect(player.sounding()).toBe(false);
    expect(result.current.silenced).toBe(false);
  });
});
