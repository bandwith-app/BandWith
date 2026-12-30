/**
 * Playing inside the song page (Repertoire 2.0, block 2): what Practice did in the reader is here,
 * and nothing on this page opens Practice any more. What the page says is what the audio does.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/liveAudio', async (orig) => {
  const real = await orig<typeof import('@/lib/liveAudio')>();
  return { ...real, startAudioScheduler: vi.fn(real.startAudioScheduler) };
});
vi.mock('@/lib/track/countRight', async (orig) => {
  const real = await orig<typeof import('@/lib/track/countRight')>();
  return { ...real, countRight: vi.fn(() => () => {}), readyCount: vi.fn() };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => {
  const ctx = () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [{ user_id: 'me', instrument: 'Guitar' }] }, isAdmin: true });
  return { useBand: ctx, useOptionalBand: ctx };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), light: vi.fn() } }));
vi.mock('@/lib/services/personalLayer', async (orig) => ({ ...(await orig<typeof import('@/lib/services/personalLayer')>()), usePersonalLayer: () => ({ notes: [], files: [] }) }));
vi.mock('@/lib/services/practiceTiming', () => ({ loadPracticeTiming: vi.fn(async () => null) }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songs')>()), getSongUsage: vi.fn(async () => null) }));
const reader = vi.hoisted(() => vi.fn());
vi.mock('@/lib/lyrics', async (orig) => ({ ...(await orig<typeof import('@/lib/lyrics')>()), openLyrics: reader }));

// Laptop pose on demand (iPhone Duo half folded, horizontal fold).
const pose = vi.hoisted(() => ({ laptop: false }));
vi.mock('@/lib/posture', async (orig) => {
  const real = await orig<typeof import('@/lib/posture')>();
  const laptop = { posture: 'tabletop', fold: { orientation: 'horizontal', x: 0, y: 455, width: 669, height: 40 } };
  return {
    ...real,
    usePosture: () => {
      const now = real.usePosture();
      return pose.laptop ? { ...now, ...laptop } : now;
    },
  };
});

/** The lead's answer, no sooner than this. */
const leadLate = vi.hoisted(() => ({ ms: 0, is: null as number | null }));
vi.mock('@/lib/trackLead', async (orig) => {
  const real = await orig<typeof import('@/lib/trackLead')>();
  return {
    ...real,
    startLead: async (...a: Parameters<typeof real.startLead>) => {
      const late = new Promise((r) => setTimeout(r, leadLate.ms));
      const lead = await real.startLead(...a);
      if (leadLate.ms) await late;
      return leadLate.is ?? lead;
    },
  };
});

/** The app's audio player, driven by the test; its clock runs with the timers. */
const audio = vi.hoisted(() => {
  type S = { track: { id: string; title: string } | null; ref: string | null; status: 'idle' | 'loading' | 'playing' | 'paused' | 'error'; position: number; duration: number; error: string | null; sourceUrl: string | null; previous?: string | null; retry?: boolean; noSignal?: boolean; otherwise?: boolean };
  const none: S = { track: null, ref: null, status: 'idle', position: 0, duration: 0, error: null, sourceUrl: null };
  let s = none;
  let since = 0;
  const listeners = new Set<() => void>();
  const ended = new Set<(id: string) => void>();
  const now = () => performance.now();
  const at = () => s.position + (s.status === 'playing' ? (now() - since) / 1000 : 0);
  const set = (p: Partial<S>) => {
    const position = p.position ?? at();
    since = now();
    s = { ...s, ...p, position };
    listeners.forEach((l) => l());
  };
  return {
    log: [] as string[],
    /** Each time a file was told to play. */
    told: [] as { at: number; lead?: number }[],
    /** What the next file does when it loads. */
    next: { duration: 100 } as { duration: number; error?: string; retry?: boolean; previous?: string; /** Its length is known, its sound isn't here yet. */ slow?: boolean; /** The error is for lack of signal. */ noSignal?: boolean },
    get: () => s,
    set,
    at,
    end: () => {
      const id = s.track!.id;
      set({ status: 'paused', position: 0 });
      ended.forEach((l) => l(id));
    },
    reset() {
      s = none;
      this.log.length = 0;
      this.told.length = 0;
      this.next = { duration: 100 };
    },
    listeners,
    ended,
  };
});
const playPracticeSong = vi.hoisted(() => vi.fn(() => true));
const splitTold = vi.hoisted(() => [] as (boolean | undefined)[]);
const barsSeen = vi.hoisted(() => [] as number[]);
vi.mock('../reading/useSongPlay', async (orig) => {
  const real = await orig<typeof import('../reading/useSongPlay')>();
  return {
    ...real,
    useSongPlay: (args: Parameters<typeof real.useSongPlay>[0]) => {
      const play = real.useSongPlay(args);
      splitTold.push(args.split);
      barsSeen.push(play.bars);
      return play;
    },
  };
});
vi.mock('@/lib/practiceSession', async (orig) => ({ ...(await orig<typeof import('@/lib/practiceSession')>()), playPracticeSong }));
vi.mock('@/lib/audioPlayer', async () => {
  const { useSyncExternalStore } = await import('react');
  const sub = (l: () => void) => {
    audio.listeners.add(l);
    return () => void audio.listeners.delete(l);
  };
  const stopPlayer = () => {
    audio.log.push('close');
    audio.set({ track: null, ref: null, status: 'idle', position: 0, duration: 0, error: null });
  };
  return {
    usePlayer: () => useSyncExternalStore(sub, audio.get, audio.get),
    usePlayerStatus: () => useSyncExternalStore(sub, () => audio.get().status),
    playerState: audio.get,
    onPlayerChange: sub,
    onPlayerEnded: (l: (id: string) => void) => {
      audio.ended.add(l);
      return () => void audio.ended.delete(l);
    },
    playerClock: () => (audio.get().track ? { trackId: audio.get().track!.id, position: audio.at(), playing: audio.get().status === 'playing', stalled: false } : null),
    primePlayer: () => audio.log.push('prime'),
    playTrack: async (track: { id: string; title: string }, ref: string, at = 0) => {
      audio.log.push(`load ${at.toFixed(1)}`);
      audio.set({ track, ref, status: 'loading', position: at, duration: 0, error: null, retry: false, previous: null, noSignal: false, otherwise: false });
      await Promise.resolve();
      if (audio.next.error) audio.set({ status: 'error', error: audio.next.error, sourceUrl: ref, retry: !!audio.next.retry, noSignal: !!audio.next.noSignal });
      else audio.set({ duration: audio.next.duration, previous: audio.next.previous ?? null, ...(audio.get().status === 'loading' ? { status: 'playing' as const } : {}) });
    },
    changeAtNextPlay: () => audio.set({ otherwise: true }),
    holdPlayer: () => {
      audio.log.push('hold');
      if (audio.get().status === 'playing' || audio.get().status === 'loading') audio.set({ status: 'paused' });
    },
    togglePlay: (_asLoaded?: boolean, lead?: number) => {
      const on = audio.get().status !== 'playing' && audio.get().status !== 'loading';
      audio.log.push(on ? 'play' : 'pause');
      if (on) audio.told.push({ at: performance.now(), lead });
      if (on && audio.next.slow) {
        audio.next.slow = false;
        audio.set({ status: 'loading' });
        setTimeout(() => audio.get().status === 'loading' && audio.set({ status: 'playing' }), 60);
        return;
      }
      audio.set({ status: on ? 'playing' : 'paused' });
    },
    pausePlayer: () => {
      if (audio.get().status === 'loading') return stopPlayer();
      if (audio.get().status === 'playing') audio.set({ status: 'paused' });
    },
    seekTo: (s: number) => {
      audio.log.push(`seek ${s.toFixed(1)}`);
      audio.set({ position: s });
    },
    rewindPlayer: () => {
      audio.log.push('rewind');
      if (audio.get().track) audio.set({ status: 'paused', position: 0 });
    },
    restartPlayer: vi.fn(),
    stopPlayer,
  };
});

import { SongPage, type SongPageProps } from '../SongPage';
import { isTakenOff } from '@/lib/takenOffFiles';
import { useSongBehind } from '../reading/useSongFull';
import { PersonalLayerSheets } from '../PersonalLayer';
import { handleBackFromStack } from '@/lib/backStack';
import { APP_TOAST_EVENT } from '@/lib/appToast';
import type { Song } from '@/lib/services/songs';
import type { SongInSetlist } from '@/lib/songPage/inSetlist';
import { setKeyAt } from '@/lib/songPage/setKeys';
import { watchSound } from '@/test/soundWatch';
import { StageCountInOverlay } from '@/app/components/dashboard/StageCountIn';
import { startCountIn } from '@/lib/countIn';
import { meterOf } from '@/lib/meter';
import { stopMusicForGood } from '@/lib/musicPlace';
import { startAudioScheduler } from '@/lib/liveAudio';
import { countRight } from '@/lib/track/countRight';

const bar = (c: string) => ({ chords: [c] });
const song = {
  id: 'song-1',
  band_id: 'band-1',
  title: 'Harbor Lights',
  artist: 'Nora Whitfield',
  key: 'G',
  bpm: 120,
  time_signature: '4/4',
  status: 'ready',
  priority: 'normal',
  count_in_bars: 1,
  // 8 bars at 120: 16 seconds, a line every two bars.
  lyrics: '## Verse\n[G]Harbor lights are [D]burning low\n[Em]Every boat is [C]coming home\n\n## Chorus\n[C]Sing it slow, [D]sing it clear\n[G]Nobody waits here [G]anymore',
  chord_chart: { v: 1, source: 'ireal', title: 'Harbor Lights', time: '4/4', sections: [{ label: 'Verse', bars: ['G', 'D', 'Em', 'C'].map(bar) }, { label: 'Chorus', bars: ['C', 'D', 'G', 'G'].map(bar) }] },
} as unknown as Song;
const withFile = { ...song, audio_url: 'https://example.com/harbor.mp3' } as Song;
const props = (over: Partial<SongPageProps> = {}): SongPageProps => ({
  song,
  isAdmin: true,
  pane: false,
  onClose: vi.fn(),
  onPlay: vi.fn(),
  onOpenChart: vi.fn(),
  onEdit: vi.fn(),
  onSuggestChange: vi.fn(),
  onSetStatus: vi.fn(),
  onDelete: vi.fn(),
  onOpenExternal: vi.fn(),
  onSaved: vi.fn(),
  ...over,
});
const show = (over: Partial<SongPageProps> = {}) => {
  const p = props(over);
  const view = render(
    <>
      <SongPage {...p} />
      <PersonalLayerSheets />
    </>,
  );
  return { ...view, p };
};
const page = () => screen.getByTestId('song-reading');
const music = () => page().querySelector<HTMLElement>('[data-song-body]')!;
const state = () => (page().querySelector('[data-song-count]') ? 'counting' : page().querySelector<HTMLElement>('[data-play]')!.dataset.play);
const press = () => {
  // One tap is one tap: the page ignores a second one in the same moment.
  wait(450);
  tap(page().querySelector('[data-song-count] button, [data-play]')!);
};
const away = () => page().querySelector('[data-menu="bottom"]')!.hasAttribute('data-away');
const tap = (el: Element) => fireEvent.click(el, { detail: 1 });
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
const lit = () => [...page().querySelectorAll('[data-line][data-follow-now]')].map((x) => x.textContent);
const place = () => page().querySelector('[data-song-place]')?.textContent;
const hide = (v: 'hidden' | 'visible') =>
  act(() => {
    Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
/** One bar at 120 is 2 s; the count is one bar, a moment after the tap. */
const COUNTED = 3600;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-page-v2', 'on');
  localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2, songs: [] }));
  audio.reset();
  reader.mockClear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
});
afterEach(() => {
  cleanup();
  hide('visible');
  vi.useRealTimers();
  localStorage.clear();
});

describe('one count at a time', () => {
  it('Live opens, or counts the band in, while this page counts: the page’s count stops', async () => {
    show();
    press();
    await flush();
    expect(state()).toBe('counting');
    act(() => stopMusicForGood());
    await flush();
    expect(state()).not.toBe('counting');
    wait(COUNTED);
    expect(state()).not.toBe('playing');
  });
});

describe('a recording with its own drums before bar 1', () => {
  const url = 'https://example.com/harbor.mp3';
  // A one-second fill before a two-second count.
  const plan = { v: 1, file: url, key: '', bpm: 120, segments: [{ at: 1000, bpm: 120 }], bar1: 1000, from: 'audio', ok: { grid: true, sections: true, lyrics: false }, sections: [{ name: 'Verse', bars: 8, lines: [] }], track: 1, click: 0.7, drums: true };
  const drummed = { ...withFile, track_plan: plan, first_downbeat_ms: 1000 } as unknown as Song;
  /** The ticks the count lays, ms from its start. */
  const ticks = () => {
    const due = vi.mocked(startAudioScheduler).mock.calls[vi.mocked(startAudioScheduler).mock.calls.length - 1][0];
    const laid = due(0, 1e15).filter((x) => x.key.startsWith('countin:'));
    return laid.map((x) => Math.round(x.at - laid[0].at));
  };
  beforeEach(() => void vi.mocked(startAudioScheduler).mockClear());
  it('loaded here: we click up to where the file is heard, not over it', async () => {
    show({ song: drummed });
    press();
    await flush();
    expect(state()).toBe('counting');
    // On the one, not told to play yet: it would still click.
    expect(ticks()).toEqual([0, 500, 2000]);
    // It plays (from a second before bar 1): that one too is left to it.
    wait(2900);
    await flush();
    expect(audio.get().status).toBe('playing');
    expect(ticks()).toEqual([0, 500]);
  });
  it('not loaded when the count begins without it: we click all of it', async () => {
    audio.next = { duration: 0 };
    show({ song: drummed });
    press();
    await act(async () => void (await vi.advanceTimersByTimeAsync(2600)));
    expect(ticks()).toEqual([0, 500, 1000, 1500, 2000]);
  });
});

describe('the click on the right over a track with its own drums', () => {
  const url = 'sb://song-files/b/drums.wav';
  // Two bars counted (4 s), the file heard from 3 s before bar 1: ours up to there, then its drums.
  const plan = { v: 1, file: url, key: '', bpm: 120, segments: [{ at: 3000, bpm: 120 }], bar1: 3000, from: 'ear', track: 1, click: 1, sections: [{ name: 'Verse', bars: 8, lines: [] }], ok: { grid: true, sections: true, lyrics: true }, drums: true };
  const drummed = { ...song, audio_url: url, backing_track: true, track_plan: plan, first_downbeat_ms: 3000, count_in_bars: 2 } as unknown as Song;
  afterEach(() => localStorage.removeItem('bw-track-output'));
  it('it follows what the file is doing: none of ours is left once it sounds', async () => {
    localStorage.setItem('bw-track-output', 'split');
    vi.mocked(countRight).mockClear();
    show({ song: drummed });
    press();
    await flush();
    expect(state()).toBe('counting');
    const laid = () => vi.mocked(countRight).mock.calls[vi.mocked(countRight).mock.calls.length - 1][0];
    // The file is only ready: should it not start, the later beats are ours.
    const ours = () => laid().filter((b) => !b.hushed && b.inMs >= 0);
    expect(ours().length).toBeGreaterThan(1);
    await act(async () => void (await vi.advanceTimersByTimeAsync(2800)));
    expect(audio.get().status).toBe('playing');
    expect(ours()).toEqual([]);
    // Laid over the one before, which may still have a beat too close to say again.
    const calls = vi.mocked(countRight).mock;
    expect(calls.calls[calls.calls.length - 1][2]).toBe(calls.results[calls.results.length - 2].value);
  });
});

describe('a recording and a backing track (335)', () => {
  const [TAKE, TRACK] = ['https://example.com/take.mp3', 'https://example.com/track.mp3'];
  const two = { ...song, audio_url: TRACK, other_audio_url: TAKE, backing_track: true } as Song;
  const alone = { ...song, audio_url: TAKE, other_audio_url: TRACK, backing_track: false } as Song;
  it('the band plays over the track: Play is the track, with no count over it', async () => {
    show({ song: two });
    press();
    await flush();
    expect(audio.get().ref).toBe(TRACK);
    expect(state()).toBe('playing');
  });
  it('the track is kept but not used: Play is the recording', async () => {
    show({ song: alone });
    press();
    await flush();
    wait(COUNTED);
    await flush();
    expect(audio.get().ref).toBe(TAKE);
  });
  // Android's sound comes out a moment after it is asked for (12-29): counted in, the file is told that much before.
  it('on Android the file is told to play before the count’s end by the time its sound takes', async () => {
    const toldAfter = async (ua: string) => {
      const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
      localStorage.setItem('bw.trackStarts', JSON.stringify({ default: [150, 150] }));
      audio.reset();
      show({ song: alone });
      wait(450);
      const from = performance.now();
      tap(page().querySelector('[data-play]')!);
      await flush();
      for (let i = 0; i < 6000 && !audio.told.length; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(1)));
      const told = audio.told[0];
      cleanup();
      agent.mockRestore();
      return { ms: told.at - from, lead: told.lead };
    };
    const ipad = await toldAfter('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15');
    const android = await toldAfter('Mozilla/5.0 (Linux; Android 15; SM-S931U) Chrome/130 Mobile Safari/537.36');
    expect(ipad.lead).toBeUndefined();
    expect(android.lead).toBe(150);
    expect(ipad.ms - android.ms).toBeGreaterThan(140);
    expect(ipad.ms - android.ms).toBeLessThan(160);
    // Known only 100 ms before the file's moment: it leads by what is left, not by what it would have.
    leadLate.ms = ipad.ms - 100;
    const short = await toldAfter('Mozilla/5.0 (Linux; Android 15; SM-S931U) Chrome/130 Mobile Safari/537.36');
    leadLate.ms = 0;
    expect(short.lead).toBeGreaterThan(80);
    expect(short.lead).toBeLessThanOrEqual(100);
  });
  it('on Android the count is one sound: its card going to another place never makes it again', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15; SM-S931U) Chrome/130 Mobile Safari/537.36');
    const made: { pause: ReturnType<typeof vi.fn> }[] = [];
    vi.stubGlobal('Audio', function () {
      const el = Object.assign(document.createElement('audio'), { play: vi.fn(async () => {}), pause: vi.fn(), load: vi.fn() });
      made.push(el);
      return el;
    });
    URL.createObjectURL ??= () => 'blob:count';
    URL.revokeObjectURL ??= () => {};
    const view = show({ song: alone });
    press();
    await flush();
    expect(state()).toBe('counting');
    wait(900);
    const card = page().querySelector('[data-song-count]');
    pose.laptop = true; // half folded mid-count: the card goes to another place
    view.rerender(<><SongPage {...view.p} /><PersonalLayerSheets /></>);
    await flush();
    pose.laptop = false;
    expect(page().querySelector('[data-song-count]')).not.toBe(card);
    expect(state()).toBe('counting');
    expect(made).toHaveLength(1);
    expect(made[0].pause).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
  // Review 12-29: from the middle the file's moment is the count's end, and that end told the file there and then.
  it.each([['from the middle', true], ['from the start', false]] as const)('on Android, %s, a file that goes with a count heard late waits for it', async (_, middle) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15; SM-S931U) Chrome/130 Mobile Safari/537.36');
    const toldAfter = async (lead: number) => {
      leadLate.is = lead;
      audio.reset();
      show({ song: { ...alone, first_downbeat_ms: 0 } as Song });
      press();
      await flush();
      wait(COUNTED + 5000);
      await flush();
      press();
      if (!middle) tap(within(page()).getByRole('button', { name: 'Stop' }));
      audio.told.length = 0;
      const from = performance.now();
      press();
      await flush();
      for (let i = 0; i < 6000 && !audio.told.length; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(1)));
      expect(audio.told).toHaveLength(1);
      wait(10);
      expect(state()).toBe('playing');
      cleanup();
      leadLate.is = null;
      return { ms: audio.told[0].at - from, lead: audio.told[0].lead };
    };
    const onTime = await toldAfter(0);
    const late = await toldAfter(-300);
    expect(late.ms - onTime.ms).toBeGreaterThan(290);
    expect(late.ms - onTime.ms).toBeLessThan(312);
    expect(late.lead).toBeLessThanOrEqual(-290);
  });
  // Run 12, iPad on its side: 4, 3, 2, 1 and nothing. The count's own end came a millisecond before the file's start, and took it away.
  it('the count’s end comes a moment before the file’s start: the song starts all the same, once', async () => {
    show({ song: alone });
    wait(450);
    // Between one look at the clock and the next a moment goes by, as on a device.
    const now = performance.now.bind(performance);
    let looks = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now() + looks++);
    tap(page().querySelector('[data-play]')!);
    await flush();
    clock.mockRestore();
    expect(state()).toBe('counting');
    wait(1000);
    for (let i = 0; i < 3000 && state() === 'counting'; i++) wait(1);
    expect(state()).toBe('playing');
    wait(500);
    expect(state()).toBe('playing');
    expect(audio.log.filter((x) => x === 'play')).toHaveLength(1);
    expect(audio.log).not.toContain('pause');
  });
  // Walk 11 M1: a file that sounds keeps its Pause, and one taken off the song is never started again.
  it('a track added while the recording plays: the page stays on what sounds, with its Pause', async () => {
    const view = show({ song: { ...song, audio_url: TAKE } as Song });
    press();
    await flush();
    wait(COUNTED);
    await flush();
    expect(state()).toBe('playing');
    view.rerender(<SongPage {...view.p} song={two} />);
    await flush();
    expect(state()).toBe('playing');
    press();
    expect(audio.get()).toMatchObject({ ref: TAKE, status: 'paused' });
  });
  it('the recording removed while the page is open is marked taken off', async () => {
    const view = show({ song: { ...song, audio_url: TAKE } as Song });
    view.rerender(<SongPage {...view.p} song={song} />);
    await flush();
    expect(isTakenOff(song.id, TAKE)).toBe(true);
  });
  it('Files has both, each with its own Play', async () => {
    show({ song: two });
    tap(within(music()).getByRole('tabpanel'));
    tap(within(page()).getByRole('button', { name: 'Options' }));
    await flush();
    tap(screen.getByRole('button', { name: /^Files/ }));
    await flush();
    const plays = screen.getAllByRole('button', { name: /^Play · example\.com/ });
    expect(plays.map((b) => b.getAttribute('aria-label'))).toEqual(['Play · example.com · take.mp3', 'Play · example.com · track.mp3']);
    tap(plays[1]);
    await flush();
    wait(COUNTED);
    await flush();
    expect(audio.get().ref).toBe(TRACK);
  });
});

describe('with nothing to listen to', () => {
  it('counts in at the song’s BPM with its first line lit, then plays; nothing opens Practice', () => {
    const { p } = show();
    press();
    expect(page().querySelector('[data-song-count]')!.textContent).toContain('Count-in · 120 BPM');
    // One card, also while the menu that had Play goes away.
    expect(page().querySelectorAll('[data-song-count]')).toHaveLength(1);
    expect(away()).toBe(true);
    wait(50);
    expect(lit().join()).toContain('Harbor lights');
    wait(COUNTED);
    expect(state()).toBe('playing');
    wait(4000);
    expect(lit().join()).toContain('Every boat');
    expect(reader).not.toHaveBeenCalled();
    expect(p.onPlay).not.toHaveBeenCalled();
    expect(audio.log).toEqual([]);
  });

  // Antonio, 12-29: "Count-in · 133 BPM" under a song that says 132.
  it('says the song’s number when the first bar’s is within one of it, and the bar’s own when it isn’t', () => {
    const marked = (bpm: number) => ({ ...song, bpm: 132, chord_chart: { ...(song as { chord_chart: object }).chord_chart, sections: [{ label: `Verse = ${bpm}`, bars: ['G', 'D'].map(bar) }] } }) as unknown as Song;
    const { unmount } = show({ song: marked(132.527) });
    press();
    expect(page().querySelector('[data-song-count]')!.textContent).toContain('Count-in · 132 BPM');
    unmount();
    show({ song: marked(92) });
    press();
    expect(page().querySelector('[data-song-count]')!.textContent).toContain('Count-in · 92 BPM');
  });

  it('a song with no BPM is counted at 120, and the 120 is not written in it', () => {
    const { p } = show({ song: { ...song, bpm: null } as unknown as Song });
    press();
    // Walk D4: said to be the app's number, with the way to set the song's.
    expect(page().querySelector('[data-song-count]')!.textContent).toContain('No tempo yet, counting at 120');
    expect(page().querySelector('[data-song-count] [data-set-tempo]')).toBeTruthy();
    wait(COUNTED);
    expect(state()).toBe('playing');
    expect(p.onSaved).not.toHaveBeenCalled();
    expect(p.onEdit).not.toHaveBeenCalled();
  });

  it('a song with no key and nothing moved says no number for my key (walk D11)', () => {
    show({ song: { ...song, key: null } as unknown as Song });
    const spoken = [...document.querySelectorAll('button')].map((b) => b.textContent ?? '').filter((x) => x.includes('My key'));
    expect(spoken.length).toBeGreaterThan(0);
    for (const x of spoken) expect(x).not.toMatch(/My key\s*[+-]?0/);
  });

  it('a phone on its side, playing: the row at the bottom draws (walk D4: nothing used before it is made)', () => {
    const was = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q === '(max-height: 479px)', media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
    try {
      show();
      press();
      wait(COUNTED);
      expect(state()).toBe('playing');
    } finally {
      window.matchMedia = was;
    }
  });

  it('Pause stays on the bar, says it, and counts in again from it; Stop goes back to the start', () => {
    show();
    press();
    wait(COUNTED + 5000);
    press();
    expect(state()).toBe('paused');
    expect(away()).toBe(false);
    const at = place()!;
    expect(at).toMatch(/^Verse · Bar 3$/);
    wait(5000);
    expect(place()).toBe(at);
    expect(page().querySelector('[data-main-row] [data-play]')!.getAttribute('aria-label')).toBe('Play from Verse · Bar 3');
    press();
    expect(state()).toBe('counting');
    wait(COUNTED);
    expect(place()).toBe(at);
    press();
    tap(within(page()).getByRole('button', { name: 'Stop' }));
    expect(state()).toBe('stopped');
    expect(lit()).toEqual([]);
  });

  it('the cursor goes bar by bar: at once while it plays, and Play starts from it when paused', () => {
    show();
    press();
    wait(COUNTED + 500);
    const cursor = within(page()).getByLabelText('Position') as HTMLInputElement;
    expect(cursor.max).toBe('7');
    fireEvent.change(cursor, { target: { value: '4' } });
    wait(50);
    expect(state()).toBe('playing');
    expect(place()).toBe('Chorus · Bar 1');
    expect(cursor.getAttribute('aria-valuetext')).toBe('Chorus · Bar 1');
    press();
    fireEvent.change(within(page()).getByLabelText('Position'), { target: { value: '6' } });
    wait(700);
    expect(place()).toBe('Chorus · Bar 3');
    press();
    wait(COUNTED);
    expect(place()).toBe('Chorus · Bar 3');
  });

  it('at the end of the song it stops by itself and the menus are back', () => {
    show();
    press();
    wait(COUNTED + 18_000);
    expect(state()).toBe('stopped');
    expect(away()).toBe(false);
  });

  it('the page going back to its top by itself doesn’t put the menus away; the reader’s own scroll still does', () => {
    show();
    press();
    wait(COUNTED + 18_000);
    const at = (y: number) => {
      Object.defineProperty(music(), 'scrollTop', { value: y, configurable: true });
      fireEvent.scroll(music());
    };
    // Browsers take up to a second over a long page.
    for (const y of [293, 240, 160, 60, 10, 0]) {
      at(y);
      wait(150);
    }
    expect(away()).toBe(false);
    wait(1500);
    at(0);
    wait(50);
    at(40);
    expect(away()).toBe(true);
  });

  it('another app in front, or a call: paused on its bar, and it says so', () => {
    show();
    press();
    wait(COUNTED + 2500);
    hide('hidden');
    wait(10_000);
    hide('visible');
    expect(state()).toBe('paused');
    expect(place()).toBe('Verse · Bar 2');
  });

  it('the menus go when it plays, stay four seconds after a tap, and the page scrolling by itself doesn’t close them', () => {
    show();
    press();
    wait(COUNTED);
    expect(away()).toBe(true);
    tap(within(music()).getByRole('tabpanel'));
    expect(away()).toBe(false);
    Object.defineProperty(music(), 'scrollTop', { value: 300, configurable: true });
    fireEvent.scroll(music());
    expect(away()).toBe(false);
    wait(4100);
    expect(away()).toBe(true);
  });

  it('Moving highlight off: it plays, nothing lights', () => {
    show();
    tap(within(music()).getByRole('tabpanel'));
    tap(within(page()).getByRole('button', { name: 'My setup' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Moving highlight' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    press();
    wait(COUNTED + 1000);
    expect(state()).toBe('playing');
    expect(lit()).toEqual([]);
  });
});

describe('two buttons while reading (2.0, part D)', () => {
  const both = () => page().querySelector<HTMLElement>('[data-reading-buttons]');
  const arrow = () => both()?.querySelector<HTMLElement>('[data-way-in]') ?? null;
  const play = () => both()?.querySelector<HTMLElement>('[data-read-play]') ?? null;
  const press1 = () => {
    wait(450);
    tap(play()!);
  };

  it('there while the menus are away, gone while they are out: one way to the menu, none in the title', () => {
    show();
    expect(arrow()!.getAttribute('aria-label')).toBe('Show the menu');
    expect(play()!.getAttribute('aria-label')).toBe('Play');
    expect(page().querySelector('[data-song-head] button')).toBeNull();
    // For a screen reader they come before the words, as the arrow did.
    expect(both()!.compareDocumentPosition(music()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    tap(arrow()!);
    expect(away()).toBe(false);
    expect(both()).toBeNull();
    tap(within(music()).getByRole('tabpanel'));
    expect(both()).toBeTruthy();
  });

  it('Play and Pause in one touch each: the menus stay away and what is read stays', () => {
    show();
    press1();
    // Counting, the card has its own Stop.
    expect(state()).toBe('counting');
    expect(both()).toBeNull();
    wait(COUNTED);
    expect(play()!.getAttribute('aria-label')).toBe('Pause');
    wait(4000);
    press1();
    expect(state()).toBe('paused');
    expect(away()).toBe(true);
    expect(play()!.getAttribute('aria-label')).toMatch(/^Play from Verse · Bar \d$/);
    press1();
    wait(COUNTED);
    expect(state()).toBe('playing');
    // Paused from the menu, the menus are there, as before.
    tap(arrow()!);
    press();
    expect(away()).toBe(false);
  });

  it('the first times the arrow says it in words', () => {
    localStorage.removeItem('bw-song-menus');
    show();
    for (let i = 0; i < 2; i++) {
      expect(arrow()!.textContent).toBe('Show the menu');
      tap(arrow()!);
      tap(within(music()).getByRole('tabpanel'));
    }
    expect(arrow()!.textContent).toBe('');
  });

  it('a screen reader: the arrow gives the focus to the menu, Play and Pause stay under it in the menu', () => {
    show();
    fireEvent.click(arrow()!, { detail: 0 });
    wait(10);
    expect(document.activeElement?.closest('[data-menu="top"]')).toBeTruthy();
    cleanup();
    show();
    wait(450);
    play()!.focus();
    fireEvent.click(play()!, { detail: 0 });
    wait(50);
    expect(document.activeElement?.closest('[data-song-count]')).toBeTruthy();
    wait(COUNTED);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Pause');
  });

  it('in words when they fit in the strip beside Play; else the arrow alone, which still says it', () => {
    localStorage.removeItem('bw-song-menus');
    // The words of the arrow are 154 px wide; with Play and the air between they need 214.
    let room = 358;
    const wide = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.wayIn === 'words' ? 154 : 48; });
    const inner = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.dataset.readingButtons !== undefined ? room : 0; });
    try {
      show();
      expect(arrow()!.textContent).toBe('Show the menu');
      cleanup();
      room = 210;
      show();
      expect(arrow()!.textContent).toBe('');
      expect(arrow()!.getAttribute('aria-label')).toBe('Show the menu');
      expect(play()).toBeTruthy();
    } finally {
      cleanup();
      for (const m of [wide, inner]) m.mockRestore();
    }
  });

  it('they have their own room after the song, never over it; it stays with the menus out, so no word moves', () => {
    show();
    const strip = () => page().querySelector<HTMLElement>('[data-reading-strip]')!;
    const body = page().querySelector<HTMLElement>('[data-song-body]')!;
    const inFlow = () => {
      expect(strip().parentElement).toBe(body.parentElement);
      expect(body.parentElement!.className).toMatch(/\bflex-col\b/);
      for (const el of [strip(), ...strip().querySelectorAll<HTMLElement>('*')]) expect(el.getAttribute('class') ?? '').not.toMatch(/(^|\s)-?(absolute|fixed|sticky|m[trbxy]?--?\S+|z-\S+)/);
    };
    inFlow();
    expect(strip().dataset.readingStrip).toBe('bottom');
    // The arrow, then Play at the far right.
    expect([...both()!.children]).toEqual([arrow(), play()]);
    expect(both()!.className).toMatch(/\bjustify-end\b/);
    tap(arrow()!);
    expect(both()).toBeNull();
    inFlow();
    tap(within(music()).getByRole('tabpanel'));
    // The count takes the same place, in the page too.
    press1();
    const dock = page().querySelector<HTMLElement>('[data-song-dock]')!;
    expect(dock.querySelector('[data-song-count]')).toBeTruthy();
    expect(dock.className).not.toMatch(/absolute|fixed/);
    expect(strip()).toBeNull();
    wait(COUNTED);
    inFlow();
  });

  it('a phone on its side: a column at the right, which stays while the band is counted in', () => {
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('max-height: 479px'), media: q, addEventListener: () => {}, removeEventListener: () => {} })) as never;
    try {
      localStorage.removeItem('bw-song-menus');
      show();
      const strip = () => page().querySelector<HTMLElement>('[data-reading-strip]')!;
      expect(strip().dataset.readingStrip).toBe('side');
      expect(strip().parentElement!.className).toMatch(/\bflex-row\b/);
      // No room for words there.
      expect(arrow()!.textContent).toBe('');
      expect(both()!.className).toMatch(/\bflex-col\b/);
      press1();
      expect(state()).toBe('counting');
      expect(strip().dataset.readingStrip).toBe('side');
      expect(both()).toBeNull();
    } finally {
      cleanup();
      window.matchMedia = real;
    }
  });

  it('a setlist’s next song has the whole width of the page', () => {
    const songs = { id: 's', name: 'Rooftop set', index: 1, total: 3, prev: { id: 'p', title: 'Ferry Lights' }, next: { id: 'n', title: 'Paper Boats', key: 'D', bpm: 104 }, go: vi.fn() };
    const high = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(700);
    try {
      show({ setlist: songs as never });
      const card = page().querySelector<HTMLElement>('[data-next-card]')!;
      expect(card.className).not.toMatch(/\bm[rxl]-/);
      expect(card.textContent).toContain('Paper Boats');
      expect(card.textContent).toContain('104 BPM');
    } finally {
      cleanup();
      high.mockRestore();
    }
  });

  it('Spotify: Play and Pause drive its player; when it doesn’t answer, the menu says where to press', () => {
    show({ song: { ...song, spotify_id: '4uLU6hMCjMI75M1A2tKUQC' } as Song });
    press1();
    const player = page().querySelector<HTMLIFrameElement>('iframe')!;
    expect(player.src).toContain('open.spotify.com/embed');
    const asked = vi.spyOn(player.contentWindow!, 'postMessage').mockImplementation(() => {});
    const says = (isPaused: boolean) =>
      act(() => {
        window.dispatchEvent(new MessageEvent('message', { origin: 'https://open.spotify.com', source: player.contentWindow, data: { type: 'playback_update', payload: { isPaused, position: 1000, duration: 60000 } } }));
      });
    says(false);
    expect(play()!.dataset.readPlay).toBe('playing');
    press1();
    expect(asked).toHaveBeenLastCalledWith({ command: 'pause' }, 'https://open.spotify.com');
    says(true);
    expect(away()).toBe(true);
    press1();
    expect(asked).toHaveBeenLastCalledWith({ command: 'resume' }, 'https://open.spotify.com');
    wait(4100);
    expect(away()).toBe(false);
    expect(page().textContent).toContain('Press Play in the player.');
  });

  it('YouTube: Play asks its player', () => {
    show({ song: { ...song, youtube_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' } as Song });
    press1();
    expect(page().querySelector('[data-song-outside="youtube"]')).toBeTruthy();
    expect(play()!.dataset.readPlay).toBe('loading');
  });

  it('not with a sheet open, the pencil, or half folded: there every control is on the Deck', () => {
    show({ isAdmin: false });
    tap(arrow()!);
    tap(within(page()).getByRole('button', { name: 'My setup' }));
    expect(both()).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    tap(within(page()).getByRole('button', { name: 'My pencil' }));
    expect(both()).toBeNull();
    cleanup();
    pose.laptop = true;
    try {
      show();
      expect(both()).toBeNull();
    } finally {
      cleanup();
      pose.laptop = false;
    }
  });

  it('beside its list the menus are always there: no buttons over the words', () => {
    document.documentElement.setAttribute('data-bw-two-pane', '');
    try {
      show({ pane: true });
      expect(both()).toBeNull();
      expect(page().querySelector('[data-main-row] [data-play]')).toBeTruthy();
    } finally {
      document.documentElement.removeAttribute('data-bw-two-pane');
    }
  });
});

describe('with a keyboard', () => {
  it('the focus goes with the button: Play, Stop of the count, Pause; and the menus stay', () => {
    show();
    fireEvent.keyDown(window, { key: 'Tab' });
    const play = page().querySelector<HTMLElement>('[data-main-row] [data-play]')!;
    play.focus();
    wait(450);
    fireEvent.click(play, { detail: 0 });
    wait(50);
    expect(document.activeElement?.closest('[data-song-count]')).toBeTruthy();
    wait(COUNTED);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Pause');
    wait(6000);
    expect(away()).toBe(false);
  });
});

describe('with the band’s recording', () => {
  it('its length comes before its sound: Play is pressed once, and it plays', async () => {
    audio.next = { duration: 100, slow: true };
    show({ song: { ...withFile, backing_track: true } as Song });
    press();
    await flush();
    wait(100);
    expect(audio.log.filter((x) => x === 'play' || x === 'pause')).toEqual(['play']);
    expect(state()).toBe('playing');
  });

  it('waits for the file, counts in, and starts the file on the count’s end', async () => {
    show({ song: withFile });
    press();
    expect(audio.log).toEqual(['prime', 'load 0.0', 'hold']);
    await flush();
    expect(state()).toBe('counting');
    wait(1500);
    expect(audio.get().status).toBe('paused');
    wait(COUNTED);
    expect(audio.log.slice(-1)).toEqual(['play']);
    expect(state()).toBe('playing');
  });

  it('a call or another app pauses it: the page says paused, on the bar it stopped at', async () => {
    show({ song: withFile });
    press();
    await flush();
    wait(COUNTED + 4500);
    act(() => audio.set({ status: 'paused' }));
    wait(50);
    expect(state()).toBe('paused');
    expect(place()).toBe('Verse · Bar 3');
    expect(away()).toBe(false);
  });

  it('goes on in the background, as today', async () => {
    show({ song: withFile });
    press();
    await flush();
    wait(COUNTED);
    hide('hidden');
    wait(3000);
    hide('visible');
    expect(audio.get().status).toBe('playing');
    expect(state()).toBe('playing');
  });

  it('left while it is still being counted: the file never starts', async () => {
    const { unmount } = show({ song: withFile });
    press();
    await flush();
    wait(800);
    unmount();
    wait(10_000);
    expect(audio.log).not.toContain('play');
    expect(audio.get().track).toBeNull();
  });

  it('left while it plays: the page takes nothing away (musicPlace.ts decides, as for every page)', async () => {
    const { unmount } = show({ song: withFile });
    press();
    await flush();
    wait(COUNTED);
    unmount();
    expect(audio.get()).toMatchObject({ status: 'playing', track: { id: 'song-1' } });
  });

  it('stopped, then left or another song opened over it: no player stays behind, over the other song', async () => {
    const stopped = async () => {
      press();
      await flush();
      wait(COUNTED);
      tap(screen.getAllByTestId('song-reading').slice(-1)[0].querySelector('[data-song-transport] button')!);
      expect(state()).toBe('stopped');
      expect(audio.get().track?.id).toBe('song-1');
    };
    const one = show({ song: withFile });
    await stopped();
    one.unmount();
    expect(audio.get().track).toBeNull();
    // Beside the list the next page is there before this one has gone.
    show({ song: withFile });
    await stopped();
    show({ song: { ...song, id: 'song-2', title: 'Paper Boats' } as Song });
    expect(audio.get().track).toBeNull();
  });

  it('already playing when the page opens: it goes on from there, with no count', () => {
    audio.set({ track: { id: 'song-1', title: 'Harbor Lights' }, ref: withFile.audio_url!, status: 'playing', position: 4.5, duration: 100 });
    show({ song: withFile });
    wait(300);
    expect(state()).toBe('playing');
    expect(lit().join()).toContain('Every boat');
    expect(audio.log).toEqual([]);
  });

  it('a backing track counts itself in: none over it, unless asked for', async () => {
    show({ song: { ...withFile, backing_track: true } as Song });
    press();
    await flush();
    wait(10);
    expect(audio.log.slice(-1)).toEqual(['play']);
    expect(state()).toBe('playing');
  });

  it('a file that can’t play says why, and the song can still be played', async () => {
    audio.next = { duration: 0, error: 'Can’t play this recording here.' };
    show({ song: withFile });
    press();
    await flush();
    expect(screen.getByRole('alert').textContent).toBe('Can’t play this recording here.');
    expect(away()).toBe(false);
    tap(within(page()).getByRole('button', { name: 'Play without sound' }));
    wait(COUNTED + 100);
    expect(state()).toBe('playing');
    expect(lit().length).toBe(1);
  });

  it('its previous recording plays: the menu comes to say it and why, then goes; the title keeps it', async () => {
    audio.next = { duration: 100, previous: 'refused' };
    show({ song: withFile });
    press();
    await flush();
    wait(COUNTED + 100);
    expect(state()).toBe('playing');
    expect(away()).toBe(false);
    expect(within(page()).getByText('Playing the previous recording. The new one can’t be opened.')).toBeTruthy();
    expect(within(page()).getByRole('button', { name: 'Change the recording' })).toBeTruthy();
    wait(4100);
    expect(away()).toBe(true);
    expect(page().querySelector('[data-song-head]')!.textContent).toContain('Previous recording');
  });

  it('a link that doesn’t answer: Try again plays it once it does', async () => {
    audio.next = { duration: 0, error: 'The recording isn’t loading.', retry: true };
    show({ song: withFile });
    press();
    await flush();
    audio.next = { duration: 100 };
    wait(450);
    tap(within(page()).getByRole('button', { name: 'Try again' }));
    await flush();
    wait(COUNTED + 100);
    expect(state()).toBe('playing');
    expect(page().querySelector('[data-song-head]')!.textContent).not.toContain('Previous recording');
  });

  it('Files: its recording plays in the page too', async () => {
    const { p } = show({ song: withFile });
    tap(within(music()).getByRole('tabpanel'));
    tap(within(page()).getByRole('button', { name: 'Options' }));
    fireEvent.click(screen.getByRole('button', { name: /^Files/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Files' })).getByRole('button', { name: /^Play/ }));
    await flush();
    expect(p.onPlay).not.toHaveBeenCalled();
    expect(reader).not.toHaveBeenCalled();
    expect(state()).toBe('counting');
  });
});

describe('YouTube and Spotify', () => {
  const both = { ...withFile, youtube_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' } as Song;
  const video = () => page().querySelector<HTMLIFrameElement>('iframe');
  const says = (playerState: number) =>
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { origin: 'https://www.youtube-nocookie.com', source: video()!.contentWindow, data: JSON.stringify({ event: 'onStateChange', info: playerState }) }));
    });
  const listen = () => {
    tap(within(music()).getByRole('tabpanel'));
    tap(page().querySelector('[data-q="listen"]')!);
  };

  it('nothing of theirs loads until it is asked for; chosen, the recording stops and the video is over the music, not in what scrolls', async () => {
    show({ song: both });
    expect(video()).toBeNull();
    press();
    await flush();
    wait(COUNTED);
    press();
    tap(within(page()).getByRole('button', { name: 'Stop' }));
    listen();
    expect(audio.get().track).toBeNull();
    expect(video()!.src).toContain('youtube-nocookie.com/embed/aqz-KE-bpKQ');
    expect(music().contains(video())).toBe(false);
    expect(page().querySelector('[data-no-highlight]')!.textContent).toBe('The highlight doesn’t follow YouTube.');
  });

  it('the chords over the words stay as this person has them', () => {
    show({ song: both });
    const view = () => within(page()).getByRole('tabpanel').dataset.view;
    expect(view()).toBe('chords');
    listen();
    press();
    says(1);
    expect(view()).toBe('chords');
  });

  it('Pause only once the player itself says it plays; no answer: it says where to press', () => {
    show({ song: both });
    listen();
    press();
    expect(state()).toBe('loading');
    says(1);
    expect(state()).toBe('playing');
    says(2);
    expect(state()).toBe('stopped');
    press();
    wait(4100);
    expect(page().textContent).toContain('Press Play in the player.');
    expect(state()).toBe('stopped');
  });

  it('this song’s recording started from the list: the video gives way to it', () => {
    show({ song: both });
    listen();
    press();
    says(1);
    act(() => audio.set({ track: { id: 'song-1', title: 'Harbor Lights' }, ref: both.audio_url!, status: 'playing', position: 0, duration: 100 }));
    wait(10);
    expect(video()).toBeNull();
    expect(state()).toBe('playing');
  });
});

describe('one sound at a time', () => {
  it('another song starts: the one played without sound pauses', () => {
    show();
    press();
    wait(COUNTED + 100);
    act(() => audio.set({ track: { id: 'song-9', title: 'Ferry Lights' }, ref: 'x', status: 'playing', position: 0, duration: 60 }));
    wait(10);
    expect(state()).toBe('paused');
  });
});

describe('Play from here', () => {
  const holdOn = (el: Element) => {
    fireEvent.pointerDown(el, { button: 0, pointerType: 'touch', clientX: 10, clientY: 10 });
    wait(600);
    fireEvent.pointerUp(el);
  };

  it('a line held: Play from here, and everything the hold did before', () => {
    show();
    holdOn(music().querySelector('[data-line="1:0"]')!);
    const sheet = screen.getByRole('dialog', { name: 'This line' });
    for (const name of [/^Play from here/, /^Note for me/, /^Copy line/, /^Copy all/]) expect(within(sheet).getByRole('button', { name })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Play from here/ }));
    wait(COUNTED + 100);
    expect(place()).toBe('Chorus · Bar 1');
    expect(lit().join()).toContain('Sing it slow');
  });

  it('a bar held on the chart: the same two things', () => {
    show();
    tap(within(music()).getByRole('tabpanel'));
    tap(screen.getByRole('tab', { name: 'Chart' }));
    holdOn(music().querySelector('[data-cell="1:2"]')!);
    const sheet = screen.getByRole('dialog', { name: 'Chorus · Bar 3' });
    expect(within(sheet).getByRole('button', { name: /^Note for me/ })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Play from here/ }));
    wait(COUNTED + 100);
    expect(place()).toBe('Chorus · Bar 3');
  });

  it('without holding: Options, Play from a point, each part with its lines', () => {
    show();
    tap(within(music()).getByRole('tabpanel'));
    tap(within(page()).getByRole('button', { name: 'Options' }));
    fireEvent.click(screen.getByRole('button', { name: /^More/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Play from a point/ }));
    const sheet = screen.getByRole('dialog', { name: 'Play from a point' });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Nobody waits here/ }));
    wait(COUNTED + 100);
    expect(place()).toBe('Chorus · Bar 3');
  });
});

describe('repeat signs', () => {
  // Verse twice, with two endings, then the chorus: G D | Em (1) | G D | C (2) | C D.
  const turns = {
    ...song,
    chord_chart: {
      ...(song.chord_chart as object),
      sections: [
        { label: 'Verse', bars: [{ chords: ['G'], repeatStart: true }, bar('D'), { chords: ['Em'], ending: 1, repeatEnd: true }, { chords: ['Am'], ending: 2 }] },
        { label: 'Chorus', bars: ['C', 'F'].map(bar) },
      ],
    },
  } as unknown as Song;
  const PLAYED = ['0:0', '0:1', '0:2', '0:0:2', '0:1:2', '0:3', '1:0', '1:1'];
  const cells = () => [...page().querySelectorAll('[data-cell]')].map((x) => x.getAttribute('data-cell'));
  const now = () => [...page().querySelectorAll('[data-cell][data-follow-now]')].map((x) => x.getAttribute('data-cell')).join();
  const heading = () => page().querySelector('[data-chart-section][data-follow-now] h3')?.textContent;
  const signs = () => {
    if (away()) tap(music());
    tap(within(page()).getByRole('button', { name: 'My setup' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Repeat signs' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).pop()!);
  };
  const open = () => {
    localStorage.setItem('bw-song-opens', 'structure');
    show({ song: turns });
  };

  it('off: every bar in the order it is played, each lit in its turn, with its own section', () => {
    localStorage.setItem('bw-song-repeats', 'off');
    open();
    expect(cells()).toEqual(PLAYED);
    press();
    wait(COUNTED);
    const seen = PLAYED.map(() => {
      const x = [now(), heading()];
      wait(2000);
      return x;
    });
    expect(seen.map((x) => x[0])).toEqual(PLAYED);
    expect(seen.map((x) => x[1])).toEqual([...Array(6).fill('Verse'), 'Chorus', 'Chorus']);
  });

  it('changed while it plays: the same bar goes on, in both forms', () => {
    open();
    expect(cells()).toEqual(['0:0', '0:1', '0:2', '0:3', '1:0', '1:1']);
    press();
    // The second time through the verse, its second bar.
    wait(COUNTED + 8000);
    expect(now()).toBe('0:1');
    signs();
    expect(cells()).toEqual(PLAYED);
    expect(now()).toBe('0:1:2');
    expect(state()).toBe('playing');
    signs();
    expect(now()).toBe('0:1');
    wait(2000);
    expect(now()).toBe('0:3');
  });

  it('a bar held in the full chart plays from that time, not from the nearest one', () => {
    localStorage.setItem('bw-song-repeats', 'off');
    open();
    const el = page().querySelector('[data-cell="0:1:2"]')!;
    fireEvent.pointerDown(el, { button: 0, pointerType: 'touch', clientX: 10, clientY: 10 });
    wait(700);
    fireEvent.pointerUp(el);
    fireEvent.click(screen.getByRole('button', { name: /Play from here/ }));
    wait(COUNTED);
    expect(now()).toBe('0:1:2');
  });

  it('a chart with no repeats has nothing to choose', () => {
    localStorage.setItem('bw-song-opens', 'structure');
    show();
    if (away()) tap(music());
    tap(within(page()).getByRole('button', { name: 'My setup' }));
    expect(screen.queryByRole('switch', { name: 'Repeat signs' })).toBeNull();
  });
});

describe('beside its list, on two columns', () => {
  const wide = () => document.documentElement.setAttribute('data-bw-two-pane', '');
  const whole = () => screen.getByTestId('song-page').classList.contains('bw-song-full');
  const back = () => within(page()).queryByRole('button', { name: 'Back to the list' });
  afterEach(() => {
    document.documentElement.removeAttribute('data-bw-two-pane');
    document.documentElement.removeAttribute('data-bw-wide');
  });

  it('Play gives the song the whole window, as on a phone; Back to the list stops it there', () => {
    wide();
    const { p } = show({ pane: true });
    expect(whole()).toBe(false);
    expect(away()).toBe(false);
    expect(back()).toBeNull();
    press();
    expect(whole()).toBe(true);
    expect(document.documentElement.hasAttribute('data-bw-song-full')).toBe(true);
    expect(away()).toBe(true);
    wait(COUNTED);
    expect(state()).toBe('playing');
    tap(music());
    expect(away()).toBe(false);
    wait(4100);
    expect(away()).toBe(true);
    // Its way back is in the menu, a tap away.
    tap(music());
    tap(back()!);
    expect(whole()).toBe(false);
    expect(document.documentElement.hasAttribute('data-bw-song-full')).toBe(false);
    expect(state()).toBe('stopped');
    expect(away()).toBe(false);
    expect(p.onClose).not.toHaveBeenCalled();
  });

  // There the list is under the page, not beside it: one Back brings it (run 52007296477 on the upright iPad: "Back to
  // the list" stopped the song, left its page over the dark list, and nothing offered Resume).
  it('a tablet held upright: Play gives it the whole window too, and its arrow is Back, as on a phone', () => {
    document.documentElement.setAttribute('data-bw-wide', '');
    const { p } = show({ pane: true });
    expect(whole()).toBe(false);
    press();
    expect(whole()).toBe(true);
    expect(document.documentElement.hasAttribute('data-bw-song-full')).toBe(true);
    wait(COUNTED);
    tap(music());
    expect(back()).toBeNull();
    // Closed while it plays: the music stops because its page is left, and that offers Resume (musicPlace.ts).
    tap(within(page()).getByRole('button', { name: 'Back' }));
    expect(p.onClose).toHaveBeenCalledTimes(1);
    expect(state()).toBe('playing');
    act(() => void handleBackFromStack());
    expect(p.onClose).toHaveBeenCalledTimes(2);
  });

  it('a tablet held upright: Resume opens the song playing, and it has the whole window again', () => {
    document.documentElement.setAttribute('data-bw-wide', '');
    audio.set({ track: { id: 'song-1', title: 'Harbor Lights' }, ref: withFile.audio_url!, status: 'playing', position: 4.5, duration: 100 });
    show({ pane: true, song: withFile });
    expect(state()).toBe('playing');
    expect(whole()).toBe(true);
  });

  it('a tap on a line does the same without playing; the system’s Back comes out of it, then closes the song', () => {
    wide();
    const { p } = show({ pane: true });
    tap(page().querySelector('[data-line]')!);
    expect(whole()).toBe(true);
    expect(away()).toBe(true);
    expect(state()).toBe('stopped');
    act(() => void handleBackFromStack());
    expect(whole()).toBe(false);
    expect(p.onClose).not.toHaveBeenCalled();
    act(() => void handleBackFromStack());
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });

  it('a gig or a chat opened over it: both columns are in sight, and Back gives the song its window again', () => {
    wide();
    const Behind: React.FC<{ on: boolean }> = ({ on }) => {
      useSongBehind(on);
      return null;
    };
    show({ pane: true });
    press();
    expect(whole()).toBe(true);
    const other = render(<Behind on />);
    expect(whole()).toBe(false);
    expect(document.documentElement.hasAttribute('data-bw-song-full')).toBe(false);
    other.rerender(<Behind on={false} />);
    expect(whole()).toBe(true);
  });

  it('in a setlist the next song starts with the whole window too, and a song opened again starts beside its list', () => {
    wide();
    const at = (index: number, start?: SongInSetlist['start']): SongInSetlist => ({ name: 'Weekly rehearsal', index, total: 2, prev: null, next: null, key: null, go: vi.fn(), goesOn: true, setGoesOn: vi.fn(), ended: vi.fn(), start: start ?? null }) as unknown as SongInSetlist;
    const { rerender } = render(<SongPage {...props({ pane: true, setlist: at(0) })} />);
    press();
    expect(whole()).toBe(true);
    // The arrow closes the song on its setlist, which goes on playing, as on a phone.
    expect(back()).toBeNull();
    rerender(<SongPage {...props({ pane: true, song: { ...song, id: 'song-2', title: 'Paper Boats' } as Song, setlist: at(1, { n: 1, wait: true } as SongInSetlist['start']) })} />);
    expect(whole()).toBe(true);
    wait(200);
    cleanup();
    show({ pane: true });
    expect(whole()).toBe(false);
  });

  it('on a phone nothing says Back to the list', () => {
    show();
    press();
    wait(COUNTED);
    tap(music());
    expect(back()).toBeNull();
    expect(whole()).toBe(false);
  });
});

describe('opened from a setlist', () => {
  const set = (over: Partial<SongInSetlist> = {}): SongInSetlist => ({
    name: 'Rooftop set',
    index: 2,
    total: 11,
    key: null,
    prev: { id: 'p', title: 'Ferry Lights', key: 'Bb', bpm: 96 },
    next: { id: 'n', title: 'Paper Boats', key: 'D', bpm: 104 },
    go: vi.fn(),
    ended: vi.fn(),
    start: null,
    goesOn: true,
    setGoesOn: vi.fn(),
    ...over,
  });
  const soon = () => page().querySelector<HTMLElement>('[data-song-soon]');
  afterEach(() => void (pose.laptop = false));

  it('the Duo half folded: what comes next and Play are at the bottom of the lower half, and Play moves nothing', () => {
    pose.laptop = true;
    const setlist = set();
    show({ setlist });
    const deck = () => page().querySelector<HTMLElement>('[data-deck]')!;
    expect(deck().textContent).toContain('Next songPaper Boats');
    // One of each: the rows over it have neither.
    expect(page().querySelectorAll('[data-play]')).toHaveLength(1);
    expect(page().querySelectorAll('[data-turn]')).toHaveLength(2);
    const button = within(deck()).getByRole('button', { name: 'Play' });
    tap(button);
    // The count too is stopped where it was started, and only there.
    expect(state()).toBe('counting');
    expect(within(page()).getAllByRole('button', { name: 'Stop the count-in' })).toEqual([button]);
    wait(COUNTED);
    expect(within(deck()).getByRole('button', { name: 'Pause' })).toBe(button);
    expect(deck().textContent).toContain('Paper Boats');
    tap(within(deck()).getByRole('button', { name: 'Go on to Paper Boats' }));
    expect(setlist.go).toHaveBeenCalledWith(1, true);
  });
  const swipe = (from: number, to: number, how: { pointerType?: string; to?: 'cancel' } = {}) => {
    const el = music();
    const at = (x: number) => ({ pointerId: 1, isPrimary: true, button: 0, pointerType: how.pointerType ?? 'touch', clientX: x, clientY: 300 });
    el.setPointerCapture = vi.fn();
    fireEvent.pointerDown(el, at(from));
    fireEvent.pointerMove(el, at((from + to) / 2));
    fireEvent.pointerMove(el, at(to));
    fireEvent[how.to === 'cancel' ? 'pointerCancel' : 'pointerUp'](el, at(to));
  };

  it('says its place and the setlist, before and after, in the menu and at the end of the page', () => {
    const setlist = set();
    show({ setlist });
    expect(page().querySelector('[data-song-head]')!.textContent).toContain('3 of 11 · Rooftop set');
    const card = () => page().querySelector('[data-next-card]')!;
    if (!away()) tap(music());
    expect(away()).toBeTruthy();
    expect(card().className).not.toContain('invisible');
    tap(card().querySelector('button:last-of-type')!);
    expect(setlist.go).toHaveBeenLastCalledWith(1, false);
    // The menu open: the same songs are in its row, so the card leaves them to it and keeps its room.
    tap(music());
    expect(card().className).toContain('invisible');
    const row = page().querySelector('[data-set-row]')!;
    expect(row.textContent).toContain('Paper Boats');
    tap(within(row as HTMLElement).getByRole('button', { name: 'Go on to Paper Boats' }));
    expect(setlist.go).toHaveBeenLastCalledWith(1, false);
    tap(within(row as HTMLElement).getByRole('button', { name: 'Go back to Ferry Lights' }));
    expect(setlist.go).toHaveBeenLastCalledWith(-1, false);
  });

  it('played in another key here: the title says it, the chords move, mine on top; the song alone stays as it is', () => {
    const own = song.key!;
    const changeKey = vi.fn();
    show({ setlist: set({ key: setKeyAt(own, 2), changeKey, next: { id: 'n', title: 'Paper Boats', key: 'D', inSet: 'B', bpm: 104 } }) });
    const head = page().querySelector('[data-song-head]')!;
    expect(head.querySelector('[data-moved="2"]')!.textContent).toContain('2 semitones up from');
    expect(page().querySelector('[data-next-card] [data-moved="-3"]')!.textContent).toContain('B, 3 semitones down from D');
    const chords = () => [...music().querySelectorAll('[data-chord], .bw-chord')].map((x) => x.textContent).join(' ') || music().textContent!;
    const moved = chords();
    if (away()) tap(within(music()).getByRole('tabpanel'));
    tap(within(page()).getByRole('button', { name: 'Options' }));
    tap(screen.getByRole('button', { name: /^Key in this setlist/ }));
    expect(changeKey).toHaveBeenCalledTimes(1);
    cleanup();
    show();
    expect(page().querySelector('[data-moved]')).toBeNull();
    expect(chords()).not.toBe(moved);
  });

  it('over the band’s pages: the key being played first, then the one they are printed in; nothing more when they are the same', () => {
    const own = song.key!;
    const paper = { ...song, chart_url: 'https://files.example/harbor-lights.png' } as Song;
    const said = () => page().querySelector('[data-song-head]')!.textContent!;
    const view = (name: string) => {
      if (away()) tap(music());
      tap(within(page()).getByRole('tab', { name }));
    };
    const order = (...parts: string[]) => {
      const at = parts.map((x) => said().indexOf(x));
      expect(at.every((n) => n >= 0), said()).toBe(true);
      expect(at).toEqual([...at].sort((a, b) => a - b));
    };
    // Mine.
    localStorage.setItem(`bw-transpose:${song.id}`, '2');
    show({ song: paper });
    view('Lyrics');
    expect(said()).not.toContain('Pages in');
    view('Score');
    order('+2', `Pages in ${own}`, 'BPM');
    cleanup();
    // The setlist's, and mine on top.
    show({ song: paper, setlist: set({ key: setKeyAt(own, 2) }) });
    view('Score');
    order('2 semitones up from', 'My key', `Pages in ${own}`, 'Rooftop set');
    // Said once, where it stays in sight: not again over the page.
    expect(music().textContent).not.toContain('Printed in');
    expect(page().querySelectorAll('[data-menu="top"] header[data-keys] [data-printed-key]')).toHaveLength(1);
    cleanup();
    localStorage.removeItem(`bw-transpose:${song.id}`);
    show({ song: paper, setlist: set({ key: setKeyAt(own, 2) }) });
    view('Score');
    order('2 semitones up from', `Pages in ${own}`, 'Rooftop set');
    expect(said()).not.toContain('My key');
    cleanup();
    // The same key: it isn't said twice.
    show({ song: paper });
    view('Score');
    expect(said()).not.toContain('Pages in');
  });

  it('with my own key on top: the key, mine, the place in the setlist, its name; mine is bold, not in another color', () => {
    localStorage.setItem(`bw-transpose:${song.id}`, '1');
    show({ setlist: set({ key: setKeyAt(song.key!, 2) }) });
    const said = page().querySelector('[data-song-head]')!.textContent!;
    const place = page().querySelector('[data-set-place]')!.textContent!;
    const at = [said.indexOf('semitones up from'), said.indexOf('My key'), said.indexOf(place), said.indexOf('Rooftop set')];
    expect(at.every((n) => n >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    // Two keys and a setlist: no tempo, no status beside them.
    expect(said).not.toContain('BPM');
    expect(page().querySelector('[data-menu="top"]')?.textContent ?? '').not.toMatch(/BPM|Learning/);
    const mine = [...page().querySelectorAll<HTMLElement>('[data-song-head] .font-semibold')].find((x) => x.textContent!.includes('My key'))!;
    expect(mine.className).not.toContain('accent-personal');
  });

  it('a member reads the key of the setlist, with no way to change it', () => {
    show({ isAdmin: false, setlist: set({ key: setKeyAt(song.key!, 2) }) });
    expect(page().querySelector('[data-song-head] [data-moved="2"]')).toBeTruthy();
    if (away()) tap(within(music()).getByRole('tabpanel'));
    tap(within(page()).getByRole('button', { name: 'Options' }));
    expect(screen.queryByRole('button', { name: /^Key in this setlist/ })).toBeNull();
  });

  it('its first and last songs say so, with nowhere to go', () => {
    const setlist = set({ prev: null, next: null, index: 0, total: 1 });
    show({ setlist });
    tap(music());
    expect(page().querySelector('[data-next-card]')!.textContent).toBe('Last song of the setlist');
    swipe(300, 80);
    expect(setlist.go).not.toHaveBeenCalled();
  });

  it('a swipe goes on or back; from the edge, by mouse or taken back it does nothing', () => {
    const setlist = set();
    show({ setlist });
    swipe(300, 80);
    expect(setlist.go).toHaveBeenLastCalledWith(1, false);
    swipe(100, 320);
    expect(setlist.go).toHaveBeenLastCalledWith(-1, false);
    vi.mocked(setlist.go).mockClear();
    swipe(10, 320);
    swipe(300, 80, { pointerType: 'mouse' });
    swipe(300, 80, { to: 'cancel' });
    expect(setlist.go).not.toHaveBeenCalled();
  });

  it('while it plays a swipe and the arrows do nothing; Next in the menu does, and that one plays too', () => {
    const setlist = set();
    show({ setlist });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(setlist.go).toHaveBeenCalledTimes(1);
    vi.mocked(setlist.go).mockClear();
    press();
    wait(COUNTED + 100);
    swipe(300, 80);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(setlist.go).not.toHaveBeenCalled();
    tap(music());
    tap(within(page()).getByRole('button', { name: 'Go on to Paper Boats' }));
    expect(setlist.go).toHaveBeenLastCalledWith(1, true);
  });

  it('played to its end without a file: it says so, once', () => {
    const setlist = set();
    show({ setlist });
    press();
    wait(COUNTED + 16_000 + 1200);
    expect(setlist.ended).toHaveBeenCalledTimes(1);
  });

  it('after the one before: a moment with its Stop, then the count, then it plays', () => {
    show({ setlist: set({ start: { n: 1, wait: true } }) });
    expect(soon()!.textContent).toContain('Starts by itself');
    expect(soon()!.textContent).toContain('3 of 11 · Rooftop set');
    wait(2900);
    expect(soon()).toBeTruthy();
    wait(200);
    expect(soon()).toBeNull();
    expect(state()).toBe('counting');
    wait(COUNTED);
    expect(state()).toBe('playing');
  });

  it('Stop: nothing starts, and Play is there', () => {
    show({ setlist: set({ start: { n: 1, wait: true } }) });
    tap(within(soon()!).getByRole('button', { name: 'Stop' }));
    wait(20_000);
    expect(state()).toBe('stopped');
    expect(away()).toBe(false);
  });

  it('the phone locked before a song with no recording: it waits, and is counted in once unlocked', () => {
    show({ setlist: set({ start: { n: 1, wait: true } }) });
    wait(1000);
    hide('hidden');
    wait(60_000);
    expect(soon()).toBeTruthy();
    hide('visible');
    wait(3100);
    expect(state()).toBe('counting');
    wait(COUNTED);
    expect(state()).toBe('playing');
  });

  it('locked while it plays without a recording: counted in again from that bar once unlocked, never hours later', () => {
    show({ setlist: set() });
    press();
    wait(COUNTED + 4100);
    expect(state()).toBe('playing');
    hide('hidden');
    wait(30_000);
    hide('visible');
    wait(10);
    expect(state()).toBe('counting');
    wait(COUNTED);
    expect(state()).toBe('playing');
    hide('hidden');
    wait(20 * 60_000);
    hide('visible');
    wait(5000);
    expect(state()).toBe('paused');
  });

  it('paused by hand, then locked: it stays paused; a song on its own does too', () => {
    show({ setlist: set() });
    press();
    wait(COUNTED + 100);
    press();
    hide('hidden');
    hide('visible');
    wait(5000);
    expect(state()).toBe('paused');
    cleanup();
    show();
    press();
    wait(COUNTED + 100);
    hide('hidden');
    hide('visible');
    wait(5000);
    expect(state()).toBe('paused');
  });

  it('the recording before ended with the phone locked: this one starts at once, no clock to wait for', () => {
    playPracticeSong.mockClear();
    hide('hidden');
    show({ song: withFile, setlist: set({ start: { n: 1, wait: true } }) });
    expect(playPracticeSong).toHaveBeenCalledTimes(1);
    expect(soon()).toBeNull();
  });

  it('nothing to play in it and the phone locked: on to the next at once', () => {
    const empty = { ...song, lyrics: '', chord_chart: null } as unknown as Song;
    const setlist = set({ start: { n: 1, wait: true } });
    show({ song: empty, setlist });
    hide('hidden');
    expect(setlist.go).toHaveBeenCalledWith(1, true);
  });

  it('locked during the count of a recording: the recording starts at once, nobody sees the count', async () => {
    show({ song: withFile, setlist: set() });
    press();
    await flush();
    wait(800);
    expect(state()).toBe('counting');
    hide('hidden');
    await flush();
    expect(audio.log.filter((l) => l.startsWith('play') || l.startsWith('toggle')).length).toBeGreaterThan(0);
    hide('visible');
    wait(100);
    expect(state()).toBe('playing');
  });

  it('Play setlist: the first song is counted in at once', () => {
    show({ setlist: set({ index: 0, prev: null, start: { n: 7, wait: false } }) });
    wait(10);
    expect(state()).toBe('counting');
  });

  // E5 (the walk of Dec 27): "Play setlist" on a gig looked like the show starting, and counted in at once.
  it('Play setlist on a gig: "Only for you", and it waits for a tap; then it is counted in', () => {
    const setlist = set({ index: 0, prev: null, start: { n: 8, wait: false, tap: true } });
    show({ setlist });
    wait(60_000);
    expect(state()).toBe('stopped');
    expect(soon()!.textContent).toContain('Only for you');
    expect(soon()!.textContent).toContain('1 of 11 · Rooftop set');
    // Not begun: a swipe still turns to the next song.
    swipe(300, 80);
    expect(setlist.go).toHaveBeenLastCalledWith(1, false);
    tap(within(soon()!).getByRole('button', { name: 'Play' }));
    expect(soon()).toBeNull();
    expect(state()).toBe('counting');
    wait(COUNTED);
    expect(state()).toBe('playing');
  });

  it('on a gig, a first song with nothing in it: nothing goes on by itself either', () => {
    const setlist = set({ index: 0, prev: null, start: { n: 9, wait: false, tap: true } });
    show({ song: { ...song, lyrics: '', chord_chart: null } as unknown as Song, setlist });
    // One lime button: Play.
    expect(within(page()).getByRole('button', { name: 'Add lyrics' }).getAttribute('data-variant')).toBe('outline');
    wait(60_000);
    expect(setlist.go).not.toHaveBeenCalled();
    tap(within(soon()!).getByRole('button', { name: 'Play' }));
    expect(setlist.go).toHaveBeenCalledWith(1, true);
  });

  it('nothing to play in it: it says so and goes on after a while; Stop keeps it there', () => {
    const empty = { ...song, lyrics: '', chord_chart: null } as unknown as Song;
    const setlist = set({ start: { n: 1, wait: true } });
    const { unmount } = show({ song: empty, setlist });
    expect(music().textContent).toContain('No lyrics or chart yet');
    // What comes next and when; adding the words is there, never louder than that.
    expect(soon()!.textContent).toContain('Goes on in 10 s');
    expect(soon()!.textContent).toContain('Paper Boats');
    expect(within(page()).getByRole('button', { name: 'Add lyrics' }).getAttribute('data-variant')).toBe('outline');
    wait(4000);
    expect(soon()!.textContent).toContain('Goes on in 6 s');
    wait(6100);
    expect(setlist.go).toHaveBeenCalledWith(1, true);
    unmount();
    const again = set({ start: { n: 2, wait: true } });
    show({ song: empty, setlist: again });
    tap(within(soon()!).getByRole('button', { name: 'Stop' }));
    wait(20_000);
    expect(again.go).not.toHaveBeenCalled();
  });

  it('a recording and no words yet: Play is the one lime button, adding the words is beside it', () => {
    show({ song: { ...withFile, lyrics: '', chord_chart: null } as unknown as Song });
    expect(within(page()).getByRole('button', { name: 'Add lyrics' }).getAttribute('data-variant')).toBe('outline');
    expect([...page().querySelectorAll('[data-variant="primary"]')].map((b) => b.getAttribute('data-play'))).toEqual(['stopped']);
  });

  it('started by itself and its file can’t play: it goes on without sound; started by hand it asks', async () => {
    audio.next = { duration: 0, error: 'Couldn’t load' };
    show({ song: withFile, setlist: set({ start: { n: 1, wait: true } }) });
    wait(3100);
    await flush();
    wait(COUNTED + 100);
    expect(state()).toBe('playing');
    expect(page().querySelector('[data-song-error]')).toBeNull();
    cleanup();
    audio.reset();
    // The first one (Play setlist), or after one with nothing to play: it starts at once, and nobody chose it either.
    audio.next = { duration: 0, error: 'Couldn’t load' };
    show({ song: withFile, setlist: set({ start: { n: 2, wait: false } }) });
    await flush();
    wait(COUNTED + 100);
    expect(state()).toBe('playing');
    expect(page().querySelector('[data-song-error]')).toBeNull();
    cleanup();
    audio.reset();
    audio.next = { duration: 0, error: 'Couldn’t load' };
    show({ song: withFile, setlist: set() });
    press();
    await flush();
    wait(100);
    expect(page().querySelector('[data-song-error]')).toBeTruthy();
  });

  it('My setup: the next one starts by itself, or not', () => {
    const setlist = set();
    show({ setlist });
    tap(music());
    tap(within(page()).getByRole('button', { name: 'My setup' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Next song starts by itself' }));
    expect(setlist.setGoesOn).toHaveBeenCalledWith(false);
  });
});

describe('track left, click right: only on a tempo somebody confirmed', () => {
  const at = (grid: boolean) => ({ ...song, audio_url: 'sb://song-files/b/t.wav', backing_track: true, track_plan: { v: 1, file: 'sb://song-files/b/t.wav', bpm: 96, segments: [], bar1: 0, from: 'ear', key: '', track: 1, click: 1, sections: [{ name: 'Verse', bars: 8, lines: [] }], ok: { grid, sections: true, lyrics: true } } }) as unknown as Song;
  // What the page tells its own Play: the count goes to the right, and the stereo button shows, only then.
  it.each([true, false])('confirmed %s', (grid) => {
    localStorage.setItem('bw-track-output', 'split');
    show({ song: at(grid), isAdmin: true });
    expect(splitTold[splitTold.length - 1]).toBe(grid);
    localStorage.removeItem('bw-track-output');
  });
});

describe('“Click on the right. Tap for stereo” cuts nothing (walk 9 E3)', () => {
  const split = { ...song, audio_url: 'sb://song-files/b/t.wav', backing_track: true, track_plan: { v: 1, file: 'sb://song-files/b/t.wav', bpm: 120, segments: [], bar1: 0, from: 'ear', key: '', track: 1, click: 1, sections: [{ name: 'Verse', bars: 8, lines: [] }], ok: { grid: true, sections: true, lyrics: true } } } as unknown as Song;
  const stereo = () => within(page()).queryByLabelText('Click on the right. Tap for stereo.');
  const counts = () => barsSeen[barsSeen.length - 1];
  const start = async () => {
    // The count on the right, silent here.
    const node = { frequency: {}, pan: {}, gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: (to: unknown) => to, start: vi.fn(), stop: vi.fn() };
    vi.stubGlobal('AudioContext', class { currentTime = 0; destination = {}; resume = async () => {}; createStereoPanner = () => node; createOscillator = () => node; createGain = () => node; });
    localStorage.setItem('bw-track-output', 'split');
    show({ song: split, isAdmin: true });
    press();
    await flush();
    wait(COUNTED + 4000);
    expect(state()).toBe('playing');
  };
  afterEach(() => {
    localStorage.removeItem('bw-track-output');
    vi.unstubAllGlobals();
  });

  it('playing: it goes on sounding, says from when, and the count stays as it was', async () => {
    await start();
    const before = counts();
    const at = audio.at();
    audio.log.length = 0;
    tap(stereo()!);
    await flush();
    expect(audio.log).toEqual([]);
    expect(state()).toBe('playing');
    expect(audio.at()).toBeGreaterThanOrEqual(at);
    expect(page().textContent).toContain('Stereo from the next Play.');
    expect(stereo()).toBeNull();
    expect(counts()).toBe(before);
    expect(localStorage.getItem('bw-track-output')).toBe('stereo');
  });

  it('the next Play reads the file again, from the bar it was paused on', async () => {
    await start();
    tap(stereo()!);
    await flush();
    press();
    audio.log.length = 0;
    press();
    await flush();
    expect(audio.log.find((x) => x.startsWith('load'))).toMatch(/^load [1-9]/);
    wait(COUNTED);
    expect(state()).toBe('playing');
    expect(page().textContent).not.toContain('Stereo from the next Play.');
  });

  it('paused: read again at once, at the same place, and it stays paused', async () => {
    await start();
    press();
    const at = audio.at();
    audio.log.length = 0;
    tap(stereo()!);
    await flush();
    expect(audio.log).toEqual([`load ${at.toFixed(1)}`, 'hold']);
    expect(audio.get().status).toBe('paused');
    expect(state()).toBe('paused');
  });
});

describe('no signal in a setlist (walk 9 E2)', () => {
  const said: string[] = [];
  const hear = (e: Event) => said.push((e as CustomEvent<{ message: string }>).detail.message);
  beforeEach(() => {
    said.length = 0;
    window.addEventListener(APP_TOAST_EVENT, hear);
  });
  afterEach(() => window.removeEventListener(APP_TOAST_EVENT, hear));
  const open = async (over: Partial<SongInSetlist>) => {
    audio.next = { duration: 0, error: 'Not saved here', noSignal: true };
    show({ song: withFile, setlist: { name: 'Rooftop set', index: 0, total: 2, key: null, prev: null, next: { id: 'n', title: 'Paper Boats', key: 'D', bpm: 104 }, go: vi.fn(), ended: vi.fn(), start: { n: 30, wait: false }, goesOn: true, setGoesOn: vi.fn(), ...over } });
    await flush();
    wait(COUNTED + 100);
  };

  it('the line says it is the signal', async () => {
    await open({});
    expect(said).toEqual(['No internet, and this song isn’t saved on this device: the setlist goes on without its sound.']);
    expect(state()).toBe('playing');
  });
  it('with no next song nothing goes on by itself: the page keeps saying why', async () => {
    await open({ total: 1, next: null });
    expect(said).toEqual([]);
    expect(page().querySelector('[data-song-error]')?.textContent).toContain('Not saved here');
  });
});

// Android: a start of any file, an empty one too, takes the sound from other apps for a moment.
describe('the page only opened, on Android', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('plays nothing', async () => {
    const heard = watchSound();
    show({ song: withFile });
    await act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
    expect(heard).toEqual([]);
  });

  // Live lies over the page: the page's own stops are not Live's.
  it('leaves Live’s count sounding as it comes, goes and stops', async () => {
    watchSound();
    const stopped = vi.spyOn(HTMLMediaElement.prototype, 'pause');
    const state = startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: Date.now() + 700 });
    render(<StageCountInOverlay state={state} offset={0} accent="#000" canStop={false} onStop={vi.fn()} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(800)));
    stopped.mockClear();
    const view = show({ song: withFile });
    await flush();
    view.unmount();
    expect(stopped).not.toHaveBeenCalled();
  });
});
