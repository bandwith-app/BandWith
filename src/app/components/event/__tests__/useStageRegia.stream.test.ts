/** Dec 27: the real player on a media element that sends its events as a browser does. The stand-in player of the
 * other tests says nothing on a seek, and hid that the first "Back in sync" on a streamed track did nothing. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('@/lib/regiaAudio', async () => ({
  createRegiaPlayer: (await vi.importActual<typeof import('@/lib/regiaAudio')>('@/lib/regiaAudio')).createRegiaPlayer,
  audioFailureFor: (await vi.importActual<typeof import('@/lib/regiaAudio')>('@/lib/regiaAudio')).audioFailureFor,
  audioSession: () => () => true,
  cachedAudio: async (refs: string[]) => new Set(kept ? refs : []),
  downloadAudio: async () => (kept ? { ok: true } : { ok: false, reason: 'link' }),
  playableUrl: async (ref: string) => ({ url: `file://${ref}`, local: saved }),
  unusedPlayer: () => {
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

import { useStageRegia, type RegiaCue, type RegiaSong } from '@/app/components/event/useStageRegia';
import { SAVED_AUDIO_CHANGED } from '@/lib/savedAudioEvent';
import type { StageRegiaBridge } from '@/app/components/event/useStageLive';
import { createRegiaPlayer } from '@/lib/regiaAudio';

/** A media element as a browser runs it: events come after the call that caused them. */
class El extends EventTarget {
  static last: El;
  paused = true; ended = false; seeking = false; readyState = 4; volume = 1; preload = ''; src = '';
  private base = 0; private since: number | null = null;
  constructor() { super(); El.last = this; }
  private later(n: string) { setTimeout(() => this.dispatchEvent(new Event(n)), 0); }
  setAttribute() {} removeAttribute() {}
  get duration() { return 180; }
  get currentTime() { return (this.base + (this.since == null ? 0 : performance.timeOrigin + performance.now() - this.since)) / 1000; }
  set currentTime(s: number) {
    this.base = s * 1000; if (this.since != null) this.since = performance.timeOrigin + performance.now();
    this.seeking = true; this.later('seeking');
    setTimeout(() => { this.seeking = false; this.dispatchEvent(new Event('seeked')); }, 300);
  }
  load() { this.later('canplay'); }
  async play() { this.paused = false; this.since = performance.timeOrigin + performance.now(); this.later('playing'); }
  pause() { if (this.paused) return; this.base = this.currentTime * 1000; this.since = null; this.paused = true; this.later('pause'); }
}

const SONGS = [{ id: 'r1', songId: 's1', title: 'Superstition', audio: 'sb://a/1.mp3' }];
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const now = () => performance.timeOrigin + performance.now();

describe('real player, stream, outside pause', () => {
  beforeEach(() => { localStorage.clear(); phone = null; out = MIXER; saved = false; kept = false; vi.stubGlobal('Audio', El);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] }); });
  afterEach(() => vi.useRealTimers());
  it('paused from outside (a call on Android or in a browser, the cable out): the first Back in sync plays', async () => {
      const bridge: { current: StageRegiaBridge } = { current: {} };
      const send = vi.fn(); const select = vi.fn(); const jumpTo = vi.fn();
      const hook = renderHook((p: any) => useStageRegia({ eventId: 'gig-1', setlistId: 'l1', open: true, isAdmin: true, myName: 'Anna', clientId: 'me', send, bridge, songs: SONGS, currentId: 'r1', select, jumpTo, createPlayer: createRegiaPlayer, ...p }), { initialProps: {} as any });
      act(() => hook.result.current.turnOn());
      await wait(0);
      const zero = now() + 100;
      hook.rerender({ cue: { songId: 'r1', zeroAt: zero, leaderZeroAt: zero, clock: 'me' } });
      await wait(10_000);
      expect(El.last.paused).toBe(false);
      act(() => El.last.pause());
      await wait(3_000);
      expect(hook.result.current.silenced).toBe(true);
      await act(async () => void hook.result.current.backInSync());
      await wait(3_000);
      expect(El.last.paused).toBe(false);
      expect(hook.result.current.silenced).toBe(false);
  });
});
