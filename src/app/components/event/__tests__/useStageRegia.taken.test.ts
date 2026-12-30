import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('@/lib/regiaAudio', async () => ({
  audioFailureFor: (await vi.importActual<typeof import('@/lib/regiaAudio')>('@/lib/regiaAudio')).audioFailureFor,
  audioSession: () => () => true,
  cachedAudio: async (refs: string[]) => new Set(kept ? refs : []),
  downloadAudio: async () => (kept ? { ok: true } : { ok: false, reason: 'link' }),
  playableUrl: async (ref: string) => ({ url: `file://${ref}`, local: saved }),
  createRegiaPlayer: () => {
    throw new Error('the real player is never used in tests');
  },
}));
vi.mock('@/lib/services/songs', () => ({ replaceSetlistSongs: vi.fn() }));
let phone: ((e: { state: 'began' | 'ended'; resume: boolean }) => void) | null = null;
type Out = { kind: 'usb' | 'wired' | 'speaker'; name: string } | null;
/** Where the sound goes: the cable to the mixer, unless a test says otherwise. */
const MIXER: Out = { kind: 'usb', name: 'Mixer' };
const SPEAKER: Out = { kind: 'speaker', name: 'iPad' };
let out: Out = MIXER;
let route: ((o: Out) => void) | null = null;
const goesTo = (o: Out) => {
  out = o;
  route?.(o);
};
/** Is the song's file on this device, or streamed? */
let saved = true;
/** The songs' files are saved here. */
let kept = true;
vi.mock('@/lib/audioOutput', async () => ({
  ...(await vi.importActual<typeof import('@/lib/audioOutput')>('@/lib/audioOutput')),
  currentAudioOutput: async () => out,
  setPlaybackSession: async () => {},
  onAudioOutputChange: (fn: typeof route) => {
    route = fn;
    return () => {
      route = null;
    };
  },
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
import { SAVED_AUDIO_CHANGED } from '@/lib/savedAudioEvent';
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
  let waiting = false;
  /** A stream: how long each jump takes. */
  let slow = () => 0;
  let landing: ReturnType<typeof setTimeout> | undefined;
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
      since = waiting ? null : now();
      status = 'playing';
      taken = false;
      emit();
      return true;
    }),
    pause: vi.fn(() => {
      halt();
      taken = false;
      status = 'paused';
      emit();
    }),
    seek: vi.fn((ms: number) => {
      base = ms;
      if (since != null) since = now();
      const takes = slow();
      if (!takes) return;
      // On its way: it stands at the new place until its sound has come down.
      since = null;
      waiting = true;
      clearTimeout(landing);
      if (Number.isFinite(takes))
        landing = setTimeout(() => {
          waiting = false;
          if (status === 'playing') since = now();
          emit();
        }, takes);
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
    snapshot: () => ({ status, positionMs: pos(), durationMs: status === 'idle' ? null : LENGTH, ...(taken ? { taken } : {}), ...(waiting ? { waiting } : {}) }),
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
    /** No sound to play yet: the signal is weak, or the file is being read. */
    dry: () => {
      halt();
      waiting = true;
      emit();
    },
    flows: () => {
      waiting = false;
      if (status === 'playing') since = now();
      emit();
    },
    /** Each jump takes this long (Infinity: nothing comes). */
    jumps: (ms: () => number) => {
      slow = ms;
    },
    /** A new position, told about 4 times a second. */
    tick: emit,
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

const ended = (resume = true) => act(async () => phone?.({ state: 'ended', resume }));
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
/** A call, as an iPhone or iPad says it. */
const rings = (player: { ring: () => void }) => {
  phone?.({ state: 'began', resume: false });
  player.ring();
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
    out = MIXER;
    saved = true;
    kept = true;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  });
  afterEach(() => vi.useRealTimers());

  it('a short call: the track comes back where the band is, by itself', async () => {
    const { result, player, zero, last } = await playing();
    act(() => rings(player));
    expect(result.current.silenced).toBe(true);
    await wait(8_000);
    // The song goes on for the band: nobody is told it paused.
    expect(last()).toMatchObject({ playing: true, songId: 'r1' });
    near(result.current.positionMs, 18_000);
    player.hangUp();
    await ended();
    expect(player.sounding()).toBe(true);
    near(player.at(), now() - zero);
    expect(result.current.silenced).toBe(false);
  });

  it('a call past the end of the song: silent, and the song is over', async () => {
    const { result, player, last } = await playing();
    act(() => rings(player));
    await wait(LENGTH);
    expect(result.current.silenced).toBe(false);
    expect(result.current.status).toBe('ended');
    expect(last().playing).toBe(false);
    player.hangUp();
    await ended();
    await wait(1000);
    expect(player.sounding()).toBe(false);
  });

  it('two calls in a row: back in place after each', async () => {
    const { player, zero } = await playing();
    for (const ms of [4_000, 9_000]) {
      act(() => rings(player));
      await wait(ms);
      expect(player.sounding()).toBe(false);
      player.hangUp();
      await ended();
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
    await ended();
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), now() - zero);
  });

  it('the leader stops during the call: silent after it', async () => {
    const { result, player, rerender } = await playing();
    act(() => rings(player));
    await wait(3_000);
    rerender({ cue: null });
    await wait(0);
    expect(result.current.silenced).toBe(false);
    player.hangUp();
    await ended();
    await wait(1_000);
    expect(player.sounding()).toBe(false);
  });

  it('the band goes on to the next song during the call: that one plays, in its place', async () => {
    const { player, rerender } = await playing();
    act(() => rings(player));
    await wait(3_000);
    const zero = now() + 200;
    rerender({ currentId: 'r2', cue: cueAt('r2', zero) });
    await wait(5_000);
    player.hangUp();
    await ended();
    expect(player.load).toHaveBeenLastCalledWith('file://sb://a/2.mp3');
    expect(player.sounding()).toBe(true);
    near(player.at(), now() - zero);
  });

  it('no signal: the band’s place is on this device too', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { player, zero } = await playing();
    act(() => rings(player));
    await wait(6_000);
    player.hangUp();
    await ended();
    near(player.at(), now() - zero);
    expect(player.sounding()).toBe(true);
    online.mockRestore();
  });

  it('nothing says why it stands still: silent, also once the app is seen again; one tap brings it back', async () => {
    const { result, player, zero } = await playing();
    act(() => player.ring(false));
    await wait(1_000);
    expect(result.current.silenced).toBe(false);
    await wait(1_500);
    expect(result.current.silenced).toBe(true);
    player.hangUp();
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await act(async () => void window.dispatchEvent(new Event('pageshow')));
    expect(player.sounding()).toBe(false);
    expect(result.current.silenced).toBe(true);
    await act(async () => void (await result.current.toggle()));
    expect(player.sounding()).toBe(true);
    near(player.at(), now() - zero);
    expect(result.current.silenced).toBe(false);
  });

  it('it can’t go on by itself: one tap, back in sync', async () => {
    const { result, player, zero } = await playing();
    act(() => rings(player));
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

  it('something starts it again itself (Android), nobody knows what stopped it: silent, until the tap', async () => {
    const { result, player, zero, last } = await playing();
    act(() => player.ring());
    await wait(5_000);
    player.hangUp();
    await act(async () => void (await player.play()));
    expect(player.sounding()).toBe(false);
    expect(result.current.silenced).toBe(true);
    expect(last().playing).toBe(true);
    await act(async () => void (await result.current.toggle()));
    expect(player.sounding()).toBe(true);
    near(player.at(), now() - zero);
  });

  it('played by hand, with no playhead: the song went on meanwhile', async () => {
    const { result, player } = setup();
    act(() => result.current.turnOn());
    await wait(0);
    await act(async () => void (await result.current.play(0)));
    await wait(10_000);
    act(() => rings(player));
    await wait(5_000);
    player.hangUp();
    await ended();
    near(player.at(), 15_000);
    expect(player.sounding()).toBe(true);
  });

  it('paused by hand is a pause: a call after it starts nothing', async () => {
    const { result, player, last } = await playing();
    await act(async () => void (await result.current.toggle()));
    expect(last().playing).toBe(false);
    act(() => rings(player));
    player.hangUp();
    await ended();
    await wait(5_000);
    expect(player.sounding()).toBe(false);
    expect(result.current.silenced).toBe(false);
  });
});

// On a stage a track that starts by itself in the wrong place is worse than a silence with a button.
describe('the track comes back alone only when it is certain', () => {
  beforeEach(() => {
    localStorage.clear();
    phone = null;
    out = MIXER;
    saved = true;
    kept = true;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  });
  afterEach(() => vi.useRealTimers());
  const silent = (s: { player: { sounding: () => boolean }; result: { current: { silenced: boolean } } }) => expect([s.player.sounding(), s.result.current.silenced]).toEqual([false, true]);
  const byHand = async () => {
    const s = setup();
    act(() => s.result.current.turnOn());
    await wait(0);
    await act(async () => void (await s.result.current.play(0)));
    await wait(40_000);
    return s;
  };

  it('song 1 played by hand, a call, the band moves to song 2: song 1 never starts again, and Play is song 2', async () => {
    const s = await byHand();
    act(() => rings(s.player));
    await wait(3_000);
    s.rerender({ currentId: 'r2' });
    await wait(500);
    expect(s.result.current.silenced).toBe(false);
    expect(s.result.current.loadedId).toBeNull();
    expect(s.last()).toMatchObject({ playing: false });
    s.player.hangUp();
    await ended();
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await wait(2_000);
    expect(s.player.sounding()).toBe(false);
    await act(async () => void (await s.result.current.toggle()));
    expect(s.player.load).toHaveBeenLastCalledWith('file://sb://a/2.mp3');
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), 0);
  });

  it('a cable pulled out, headphones: the pause comes with no call; unlocked, silent until the tap', async () => {
    const s = await playing();
    act(() => {
      goesTo(SPEAKER);
      s.player.ring();
    });
    s.player.hangUp();
    await wait(4_000);
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await wait(1_000);
    silent(s);
    // A call later changes nothing: what stopped the track wasn't it.
    act(() => phone?.({ state: 'began', resume: false }));
    await wait(1_000);
    await ended();
    silent(s);
  });

  it('the cable comes out during a call: silent after it, also once it is back in', async () => {
    const s = await playing();
    act(() => rings(s.player));
    await wait(2_000);
    act(() => goesTo(SPEAKER));
    await wait(3_000);
    s.player.hangUp();
    await ended();
    silent(s);
    await wait(10_000);
    act(() => goesTo(MIXER));
    await wait(100);
    silent(s);
  });

  it('the call itself moved the sound, and it moves back a moment after its end: in place', async () => {
    const s = await playing();
    act(() => {
      goesTo(SPEAKER);
      rings(s.player);
    });
    await wait(5_000);
    s.player.hangUp();
    await ended();
    silent(s);
    await wait(400);
    await act(async () => goesTo(MIXER));
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), now() - s.zero);
  });

  it('a second call right after the first: the first one’s end doesn’t count any more', async () => {
    const s = await playing();
    act(() => rings(s.player));
    await wait(2_000);
    act(() => goesTo(SPEAKER));
    await wait(1_000);
    await ended();
    silent(s);
    act(() => phone?.({ state: 'began', resume: false }));
    s.player.hangUp();
    await act(async () => goesTo(MIXER));
    silent(s);
    await wait(3_000);
    await ended();
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), now() - s.zero);
  });

  it('where the sound goes isn’t known: silent', async () => {
    out = null;
    const s = await playing();
    act(() => rings(s.player));
    await wait(2_000);
    s.player.hangUp();
    await ended();
    silent(s);
  });

  it('the system says it is over and not to go on: silent', async () => {
    const s = await playing();
    act(() => rings(s.player));
    await wait(2_000);
    s.player.hangUp();
    await ended(false);
    silent(s);
  });

  it('the pause is heard before the word of the call: a call all the same', async () => {
    const s = await playing();
    act(() => s.player.ring());
    await wait(200);
    act(() => phone?.({ state: 'began', resume: false }));
    await wait(5_000);
    s.player.hangUp();
    await ended();
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), now() - s.zero);
  });

  it('the system’s word with the track still sounding: it goes on, untouched', async () => {
    const s = await playing();
    s.player.pause.mockClear();
    act(() => phone?.({ state: 'began', resume: false }));
    await wait(300);
    act(() => s.player.tick());
    await wait(1_500);
    expect(s.player.pause).not.toHaveBeenCalled();
    expect(s.player.sounding()).toBe(true);
    expect(s.result.current.silenced).toBe(false);
  });

  it('the playhead set again a little while silent: still silent', async () => {
    const s = await playing();
    act(() => s.player.ring());
    s.player.hangUp();
    await wait(1_000);
    s.rerender({ cue: cueAt('r1', s.zero + 40) });
    await wait(1_000);
    silent(s);
    // Counted in again from the top: that is a Play, and it plays.
    const again = now() + 1_000;
    s.rerender({ cue: cueAt('r1', again) });
    await wait(3_000);
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), now() - again);
  });

  it('a weak signal for 3 s on a streamed file with no playhead: not a call, nothing is moved', async () => {
    saved = false;
    const s = await byHand();
    s.player.seek.mockClear();
    act(() => s.player.dry());
    await wait(3_000);
    expect(s.result.current.silenced).toBe(false);
    act(() => s.player.flows());
    await wait(1_000);
    expect(s.player.seek).not.toHaveBeenCalled();
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), 41_000);
  });

  it('…with the band on the playhead it would come back 3 s late: silent, with the button', async () => {
    saved = false;
    const s = await playing();
    act(() => s.player.dry());
    await wait(3_000);
    expect(s.result.current.silenced).toBe(false);
    act(() => s.player.flows());
    await wait(100);
    silent(s);
    await act(async () => void (await s.result.current.toggle()));
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), now() - s.zero);
  });

  it('a long one: silent, and it doesn’t start by itself when the signal is back', async () => {
    saved = false;
    const s = await playing();
    act(() => s.player.dry());
    await wait(6_000);
    expect(s.result.current.silenced).toBe(true);
    act(() => s.player.flows());
    await wait(1_000);
    silent(s);
  });

  it('a saved file that stands still for a while: in place by itself when it goes on', async () => {
    const s = await playing();
    act(() => s.player.dry());
    await wait(6_000);
    expect(s.result.current.silenced).toBe(true);
    act(() => s.player.flows());
    await wait(400);
    act(() => s.player.tick());
    expect(s.result.current.silenced).toBe(false);
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), now() - s.zero);
  });

  it('Pause while silent is a pause: the band is told, nothing comes back, and Play goes on from there', async () => {
    const s = await byHand();
    act(() => rings(s.player));
    await wait(5_000);
    act(() => s.result.current.pause());
    await wait(0);
    expect(s.result.current.silenced).toBe(false);
    expect(s.result.current.status).toBe('paused');
    expect(s.last().playing).toBe(false);
    s.player.hangUp();
    await ended();
    await wait(2_000);
    expect(s.player.sounding()).toBe(false);
    await act(async () => void (await s.result.current.toggle()));
    near(s.player.at(), 45_000);
  });

  it('paused by hand on the band’s playhead, then Play: where the band is, not where it was paused', async () => {
    const s = await playing();
    act(() => s.result.current.pause());
    await wait(5_000);
    await act(async () => void (await s.result.current.toggle()));
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), now() - s.zero);
  });

  /** A streamed song on the band's playhead, silent since a moment, whose jumps take `ms`. */
  const streamed = async (ms: () => number, first: P = {}) => {
    saved = false;
    kept = false;
    const s = await playing();
    if (Object.keys(first).length) s.rerender(first);
    act(() => s.player.ring());
    s.player.hangUp();
    await wait(1_000);
    s.player.jumps(ms);
    s.player.seek.mockClear();
    return s;
  };
  const tap = (s: { result: { current: { toggle: () => Promise<void> } } }) => act(async () => void s.result.current.toggle());

  it('a slow stream, each jump 2 s: one tap, never two jumps at once, and it sounds in its place', async () => {
    const s = await streamed(() => 2_000);
    await tap(s);
    expect(s.result.current.comeback).toBe('going');
    await wait(500);
    // Tapped again meanwhile: the jump under way goes on.
    await tap(s);
    expect(s.player.seek).toHaveBeenCalledTimes(1);
    await wait(5_500);
    expect(s.player.seek).toHaveBeenCalledTimes(2);
    expect(s.result.current.silenced).toBe(false);
    expect(s.result.current.comeback).toBeNull();
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), now() - s.zero);
    // The next time it knows how long a jump takes: the first one is enough.
    act(() => s.player.ring());
    s.player.hangUp();
    await wait(1_000);
    s.player.seek.mockClear();
    await tap(s);
    await wait(3_000);
    expect(s.player.seek).toHaveBeenCalledTimes(1);
    expect(s.result.current.silenced).toBe(false);
    near(s.player.at(), now() - s.zero);
  });

  it('there before the band: silent until the band is there too', async () => {
    let ms = 2_000;
    const s = await streamed(() => ms);
    await tap(s);
    await wait(2_050);
    ms = 300;
    await wait(300);
    // The second jump was asked for 2.75 s ahead and is here at once.
    expect(s.player.sounding()).toBe(false);
    expect(s.result.current.silenced).toBe(true);
    await wait(3_000);
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), now() - s.zero);
  });

  it('slower each time: after two it is silent, says why, and isn’t offered again for a while', async () => {
    let ms = 2_000;
    const s = await streamed(() => (ms *= 2));
    await tap(s);
    await wait(15_000);
    silent(s);
    expect(s.player.seek).toHaveBeenCalledTimes(2);
    expect(s.result.current.comeback).toBe('weak');
    // The band never stopped.
    expect(s.last()).toMatchObject({ playing: true, songId: 'r1' });
    await tap(s);
    expect(s.player.seek).toHaveBeenCalledTimes(2);
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(s.result.current.comeback).toBeNull();
    s.player.jumps(() => 0);
    await tap(s);
    await wait(30_000);
    expect(s.result.current.silenced).toBe(false);
    near(s.player.at(), now() - s.zero);
  });

  it('nothing comes at all: said after a few seconds, and nothing starts by itself later', async () => {
    const s = await streamed(() => Infinity);
    await tap(s);
    await wait(9_000);
    expect(s.result.current.comeback).toBe('weak');
    act(() => s.player.flows());
    await wait(1_000);
    silent(s);
    await wait(30_000);
    expect(s.result.current.comeback).toBeNull();
  });

  it('Pause or Stop while it is on its way: nothing sounds afterwards', async () => {
    for (const end of ['pause', 'stop'] as const) {
      const s = await streamed(() => 2_000);
      await tap(s);
      await wait(4_000);
      await act(async () => void s.result.current[end]());
      await wait(6_000);
      expect(s.player.sounding()).toBe(false);
      expect([s.result.current.silenced, s.result.current.comeback]).toEqual([false, null]);
      s.unmount();
    }
  });

  it('a call on its way back: silent for the call, not for the signal', async () => {
    const s = await streamed(() => 2_000);
    await tap(s);
    await wait(500);
    act(() => rings(s.player));
    await wait(500);
    expect(s.result.current.comeback).toBeNull();
    silent(s);
  });

  it('the song has come down since: it plays from this device', async () => {
    const s = await streamed(() => 2_000);
    saved = true;
    kept = true;
    await act(async () => void window.dispatchEvent(new CustomEvent(SAVED_AUDIO_CHANGED)));
    await wait(100);
    s.player.jumps(() => 0);
    s.player.load.mockClear();
    await tap(s);
    await wait(100);
    expect(s.player.load).toHaveBeenCalledTimes(1);
    expect(s.result.current.silenced).toBe(false);
    expect(s.player.sounding()).toBe(true);
    near(s.player.at(), now() - s.zero);
  });

  it('a pause from outside is looked at: the same output is a person, another one is the cable', async () => {
    const s = await playing();
    let said: unknown;
    const look = () => act(async () => void s.result.current.lookAtOutput().then((r) => (said = r)));
    await look();
    await wait(600);
    expect(said).toEqual({ steady: true, output: 'usb Mixer' });
    // The word of the cable comes a moment after the pause.
    await look();
    act(() => goesTo(SPEAKER));
    await wait(600);
    expect(said).toMatchObject({ steady: false });
    act(() => s.result.current.goSilent());
    silent(s);
    expect(s.last()).toMatchObject({ playing: true, songId: 'r1' });
    // Still the cable, a moment later.
    await look();
    await wait(600);
    expect(said).toMatchObject({ steady: false });
  });
});

describe('what the phone that plays says it holds, for a count with no click over the recording’s drums', () => {
  beforeEach(() => {
    localStorage.clear();
    phone = null;
    out = MIXER;
    saved = true;
    kept = true;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  });
  afterEach(() => vi.useRealTimers());
  const plan = { v: 1, file: 'sb://a/1.mp3', key: '', bpm: 120, segments: [{ at: 4000, bpm: 120 }], bar1: 4000, from: 'audio', ok: { grid: true, sections: true, lyrics: false }, sections: [{ name: 'Verse', bars: 8, lines: [] }], track: 1, click: 0.7, drums: true };
  const songs = [{ ...SONGS[0], bpm: 120, firstDownbeatMs: 4000, trackPlan: plan }, SONGS[1]] as RegiaSong[];
  const said = (s: ReturnType<typeof setup>) => (s.last() as { holds?: string }).holds;

  it('said once the file is loaded, taken back while a call has the sound; nothing for a song with no drums said', async () => {
    const s = setup({ songs });
    act(() => s.result.current.turnOn());
    await wait(0);
    expect(said(s)).toBeUndefined();
    s.rerender({ songs, cue: cueAt('r1', now() + 2_000) });
    await wait(100);
    expect(said(s)).toBe('sb://a/1.mp3|4000');
    expect(s.result.current.heard).toEqual({ holds: 'sb://a/1.mp3|4000', playing: false });
    await wait(3_000);
    expect(s.result.current.heard?.playing).toBe(true);
    act(() => rings(s.player));
    await wait(100);
    expect(said(s)).toBeUndefined();
    expect(s.result.current.heard).toEqual({ holds: null, playing: false });
    s.player.hangUp();
    await ended();
    await wait(100);
    expect(said(s)).toBe('sb://a/1.mp3|4000');
    s.rerender({ songs, currentId: 'r2', cue: cueAt('r2', now() + 500) });
    await wait(1_000);
    expect(said(s)).toBeUndefined();
  });
});
