/**
 * Practice: the reader's lyrics and chords follow the song's recording in
 * the mini player, as Stage follows the band (owner 12-18, "ok"). With no
 * recording, Play counts in and follows the song at its BPM.
 *
 * Why: Practice opened the reader with the recording playing, and nothing
 * moved; a singer had to scroll and find the line by ear.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ selectedBand: { id: 'band-1', members: [] }, isAdmin: true }), useBand: () => ({}) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/services/personalLayer', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/personalLayer')>()),
  usePersonalLayer: () => ({ notes: [], files: [] }),
}));
const timing = vi.hoisted(() => ({ loadPracticeTiming: vi.fn(async (_a: { songId: string; audio: string | null; userId: string | null }) => null as Record<string, unknown> | null) }));
vi.mock('@/lib/services/practiceTiming', () => timing);

// The mini player, driven by the test: what is loaded, and where the recording is.
const player = vi.hoisted(() => {
  type S = {
    track: { id: string; title: string } | null;
    /** The recording loaded (playTrack's ref). */
    ref?: string | null;
    status: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
    position: number;
    duration: number;
    error: null;
    sourceUrl: null;
    /** Waiting for data while "playing" (the file stalls): the place doesn't move. */
    stalled?: boolean;
  };
  let state: S = { track: null, ref: null, status: 'idle', position: 0, duration: 0, error: null, sourceUrl: null };
  /** Seconds into the file at `since` (performance.now), moving while playing. */
  let clock = { at: 0, since: 0 };
  const listeners = new Set<() => void>();
  const pos = () => clock.at + (state.status === 'playing' && !state.stalled ? (performance.now() - clock.since) / 1000 : 0);
  return {
    listeners,
    /** pausePlayer calls. */
    pauses: 0,
    get: () => state,
    set: (patch: Partial<S>) => {
      if (patch.position != null) clock = { at: patch.position, since: performance.now() };
      else if (patch.status || patch.stalled != null) clock = { at: pos(), since: performance.now() };
      state = { ...state, ...patch, position: patch.position ?? pos() };
      listeners.forEach((l) => l());
    },
    pos,
  };
});
vi.mock('@/lib/audioPlayer', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    usePlayer: () =>
      useSyncExternalStore(
        (l: () => void) => {
          player.listeners.add(l);
          return () => player.listeners.delete(l);
        },
        player.get,
        player.get,
      ),
    playerClock: () => {
      const s = player.get();
      return s.track ? { trackId: s.track.id, position: player.pos(), playing: s.status === 'playing', stalled: !!s.stalled } : null;
    },
    togglePlay: () => player.set({ status: player.get().status === 'playing' ? 'paused' : 'playing' }),
    pausePlayer: () => {
      player.pauses += 1;
      const st = player.get().status;
      if (st === 'playing') player.set({ status: 'paused' });
      else if (st === 'loading') player.set({ track: null, ref: null, status: 'idle', position: 0 });
    },
    rewindPlayer: () => player.get().track && player.set({ status: 'paused', position: 0 }),
    stopPlayer: () => player.set({ track: null, ref: null, status: 'idle', position: 0 }),
    seekTo: (sec: number) => player.set({ position: sec }),
    playTrack: async () => undefined,
    onPlayerEnded: () => () => undefined,
  };
});

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { LyricsViewer } from '../LyricsViewer';
import { closeLyrics, openLyrics, type LyricsDoc } from '@/lib/lyrics';
import { HIDE_HIGHLIGHT_KEY } from '@/app/components/dashboard/StageFollow';
import { timingFromBars } from '@/lib/lineTiming';
import { normalizeLyrics } from '@/lib/songFormat';
import { audioKey } from '@/lib/tempoMap';
import { __setAppFlagsForTest } from '@/lib/appFlags';
import { asSongChart, type SongChart } from '@/lib/ireal';
import { BROKEN_CHARTS } from '@/lib/__fixtures__/brokenCharts';

// 4/4 at 120, two bars a line (no timing), 24 s of recording: a line every 4 s. Verse 0, 4, 8, 12 s; Chorus 16, 20 s.
const LYRICS = [
  '# Verse',
  '[C]Ferry lights across the [G]water',
  '[F]Staten Island [C]fading slow',
  '[Am]Every horn a little [F]louder',
  '[G]Calling everyone I [C]know',
  '# Chorus',
  '[F]Hold the rail and [C]sing it',
  '[G]Hold the rail and sing it [C]home',
].join('\n');

const doc = (over: Partial<NonNullable<LyricsDoc['practice']>> = {}, docOver: Partial<LyricsDoc> = {}): LyricsDoc => ({
  songId: 'song-1',
  title: 'Ferry Lights',
  lyrics: LYRICS,
  practice: { bpm: 120, timeSignature: '4/4', audio: FERRY, ...over },
  ...docOver,
});

const FERRY = 'https://example.com/ferry.mp3';
const playing = (at: number, id = 'song-1', ref = FERRY) => act(() => player.set({ track: { id, title: 'Ferry Lights' }, ref, status: 'playing', position: at, duration: 24 }));
const lit = () => Array.from(document.querySelectorAll('[data-follow-now]')).map((el) => el.getAttribute('data-line') ?? `s${el.getAttribute('data-structure-section')}`);
const litLine = () => document.querySelector('[data-line][data-follow-now]')?.getAttribute('data-line') ?? null;
/** Past the moment in which a second tap on the same button is the same tap. */
const quiet = (ms = 450) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const view = (v: 'lyrics' | 'chords' | 'structure') => localStorage.setItem('bw-song-view', v);

beforeEach(() => {
  localStorage.clear();
  view('chords');
  timing.loadPracticeTiming.mockReset();
  timing.loadPracticeTiming.mockResolvedValue(null);
});
afterEach(() => {
  act(() => closeLyrics());
  act(() => player.set({ track: null, ref: null, status: 'idle', position: 0, stalled: false }));
  cleanup();
  vi.restoreAllMocks();
});

describe('Practice: the reader follows the recording', () => {
  it('lights the line the recording is on, follows a seek, and lets go on pause', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    playing(1);
    await waitFor(() => expect(litLine()).toBe('0:0'));
    // The tempo map and bar 1 come with the song (not in the song row), with its timing as saved now.
    expect(timing.loadPracticeTiming).toHaveBeenCalledWith({ songId: 'song-1', audio: FERRY, userId: 'me' });
    // A seek on the mini player's bar: 0:09 is the third line.
    act(() => player.set({ position: 9 }));
    await waitFor(() => expect(litLine()).toBe('0:2'));
    act(() => player.set({ position: 17 }));
    await waitFor(() => expect(litLine()).toBe('1:0'));
    // Pause: nothing is lit, the song stays where it is.
    act(() => player.set({ status: 'paused' }));
    await waitFor(() => expect(lit()).toEqual([]));
    act(() => player.set({ status: 'playing' }));
    await waitFor(() => expect(litLine()).toBe('1:0'));
  });

  it('works in all three views: Lyrics, Lyrics & chords and the Chord chart', async () => {
    view('lyrics');
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    playing(5);
    await waitFor(() => expect(litLine()).toBe('0:1'));
    fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
    await waitFor(() => expect(litLine()).toBe('0:1'));
    // The chord being played lights on its own (chord-level sync, as in Stage).
    await waitFor(() => expect(document.querySelector('[data-line="0:1"] [data-follow-chord="now"]')).not.toBeNull());
    fireEvent.click(screen.getByRole('tab', { name: 'Chord chart' }));
    act(() => player.set({ position: 17 }));
    // The chart from the lyrics: the Chorus is marked, its chord lit.
    await waitFor(() => expect(document.querySelector('[data-structure-section="1"][data-follow-now]')).not.toBeNull());
    expect(document.querySelector('[data-structure-section="1"] [data-follow-chord="now"]')).not.toBeNull();
  });

  it('outlines the next chord just before it comes (chord anticipation, half a beat)', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    // 7.85 s: the next line's first chord (Am) is due at 8 s, 150 ms away.
    act(() => player.set({ track: { id: 'song-1', title: 'Ferry Lights' }, ref: FERRY, status: 'playing', position: 7.85, duration: 24 }));
    await waitFor(() => expect(document.querySelector('[data-line="0:2"] [data-chord="0"]')?.getAttribute('data-follow-chord')).toBe('next'));
  });

  it('keeps the line being sung in view: the song scrolls to it', async () => {
    const tops: number[] = [];
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('bw-reader-body') ? 2400 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('bw-reader-body') ? 600 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const key = this.getAttribute('data-line');
      const [s, l] = (key ?? '0:0').split(':').map(Number);
      const top = key ? 100 + (s * 5 + l) * 160 : 0;
      return { top, bottom: top + 60, left: 0, right: 390, width: 390, height: key ? 60 : 0, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });
    HTMLElement.prototype.scrollTo = function (this: HTMLElement, opts?: ScrollToOptions | number) {
      if (this.classList.contains('bw-reader-body') && typeof opts === 'object') tops.push(opts.top ?? 0);
    } as typeof HTMLElement.prototype.scrollTo;
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    // jsdom has no stylesheet: the reader's body scrolls (Tailwind's overflow-y-auto).
    (document.querySelector('.bw-reader-body') as HTMLElement).style.overflowY = 'auto';
    playing(17);
    await waitFor(() => expect(litLine()).toBe('1:0'));
    // The Chorus's first line (900 px down) a third of the way down the 600 px box.
    await waitFor(() => expect(tops[tops.length - 1]).toBe(900 - 600 / 3));
  });

  it('follows only this song: another one in the player, or none, lights nothing', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    playing(9, 'another-song');
    await new Promise((r) => setTimeout(r, 120));
    expect(lit()).toEqual([]);
    playing(9);
    await waitFor(() => expect(litLine()).toBe('0:2'));
    act(() => player.set({ track: null, status: 'idle', position: 0 }));
    await waitFor(() => expect(lit()).toEqual([]));
  });

  it('a reader opened from elsewhere (no Practice) stays as it was: no follow, no switch', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics({ ...doc(), practice: undefined }));
    playing(9);
    await new Promise((r) => setTimeout(r, 120));
    expect(lit()).toEqual([]);
    expect(screen.queryByRole('switch', { name: 'Moving highlight' })).toBeNull();
  });

  it('the Moving highlight switch turns it off and on (on by default, Stage’s choice on this device)', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    playing(9);
    const sw = screen.getByRole('switch', { name: 'Moving highlight' });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    await waitFor(() => expect(litLine()).toBe('0:2'));
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(localStorage.getItem(HIDE_HIGHLIGHT_KEY)).toBe('1');
    await waitFor(() => expect(lit()).toEqual([]));
    fireEvent.click(sw);
    await waitFor(() => expect(litLine()).toBe('0:2'));
  });

  it('controls opened by hand stay open while the song follows, until the reader scrolls it by hand', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    const header = screen.getByTestId('reader-header');
    const body = document.querySelector('.bw-reader-body') as HTMLElement;
    for (const [k, v] of Object.entries({ scrollHeight: 3000, clientHeight: 400 })) Object.defineProperty(body, k, { configurable: true, get: () => v });
    const scroll = (top: number) =>
      act(() => {
        body.scrollTop = top;
        fireEvent.scroll(body);
      });
    playing(9);
    await waitFor(() => expect(litLine()).toBe('0:2'));
    // The follow scrolls down: the controls fold, as when reading.
    scroll(30);
    scroll(300);
    expect(header.hasAttribute('data-collapsed')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Show controls' }));
    expect(header.hasAttribute('data-collapsed')).toBe(false);
    // The next lines scroll the song on: the switch and the views stay in reach (phone landscape, e2e).
    scroll(500);
    scroll(700);
    expect(header.hasAttribute('data-collapsed')).toBe(false);
    expect(screen.getByRole('switch', { name: 'Moving highlight' })).toBeTruthy();
    // The reader's own scroll folds them again.
    fireEvent.wheel(body);
    scroll(720);
    scroll(900);
    expect(header.hasAttribute('data-collapsed')).toBe(true);
  });

  it('closing the reader stops it', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    playing(9);
    await waitFor(() => expect(litLine()).toBe('0:2'));
    act(() => closeLyrics());
    await waitFor(() => expect(document.querySelector('[data-follow-now]')).toBeNull());
  });

  it('with no length of its own, a lyrics-only song is spread over the recording', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    // 30 s of file for 12 bars as written: 15 bars, the Verse takes 10 of them (20 s).
    act(() => player.set({ track: { id: 'song-1', title: 'Ferry Lights' }, ref: FERRY, status: 'playing', position: 17, duration: 30 }));
    await waitFor(() => expect(litLine()).toBe('0:3'));
  });

  it('a song with no BPM can’t follow: the switch says what is missing', () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ bpm: null })));
    playing(9);
    const sw = screen.getByRole('switch', { name: 'Moving highlight' });
    expect((sw as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Add a BPM to follow this song')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Play at/ })).toBeNull();
  });
});

describe('Practice with no recording: Play at the song’s BPM', () => {
  it('counts in, then follows the song with the beat light; Stop during the count goes back to Play', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null })));
    // No recording: only the timing saved now (synced lines), no tempo map to look for.
    expect(timing.loadPracticeTiming).toHaveBeenCalledWith({ songId: 'song-1', audio: null, userId: 'me' });
    fireEvent.click(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' }));
    // The count-in strip at the top of the reader (case 48), not a full screen.
    expect(await screen.findByTestId('practice-countin')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
    await waitFor(() => expect(litLine()).toBe('0:0'), { timeout: 6000 });
    await quiet();
    // Still counting: there is no place to keep.
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(lit()).toEqual([]));
    expect(screen.queryByTestId('practice-countin')).toBeNull();
    expect(screen.queryByTestId('practice-paused')).toBeNull();
    expect(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' })).toBeTruthy();
  }, 10_000);

  describe('Pause, then Resume from there (owner, 12-22)', () => {
    /** Bars of half a second (4/4 at 480): four seconds in, the song is well past its first line. */
    const fast = () => doc({ audio: null, bpm: 480 });
    const PLAY = 'Play at 480 BPM, after a count-in';
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    const playTo = async (line: string) => {
      press(PLAY);
      await waitFor(() => expect(litLine()).toBe(line), { timeout: 8000, interval: 20 });
      // A line lights a beat before its bar (LINE_LEAD_MS): into the bar itself.
      await quiet(200);
    };

    it('Pause keeps the place, lit and named; Resume counts in and starts at that bar, not from the top', async () => {
      render(<LyricsViewer />);
      act(() => openLyrics(fast()));
      await playTo('0:2');
      press('Pause');
      const paused = await screen.findByTestId('practice-paused');
      expect(paused.textContent).toContain('Paused');
      expect(paused.textContent).toMatch(/Verse · Bar [5-8]/);
      const at = litLine()!;
      expect(['0:2', '0:3']).toContain(at);
      expect(document.querySelector('[data-stage-click]')).toBeNull();
      await quiet(900);
      // It waits there: nothing moves.
      expect(litLine()).toBe(at);
      const seen: (string | null)[] = [];
      const obs = new MutationObserver(() => seen.push(litLine()));
      obs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-follow-now'] });
      press('Resume');
      expect(await screen.findByTestId('practice-countin')).toBeTruthy();
      expect(screen.queryByTestId('practice-paused')).toBeNull();
      // The eye stays where the song comes back in, not on the first line.
      expect(document.querySelector('[data-practice-first]')).toBeNull();
      await waitFor(() => expect(litLine()).not.toBe(at), { timeout: 8000, interval: 20 });
      obs.disconnect();
      // The next line: never the top again on the way.
      expect(litLine()).toBe(at === '0:2' ? '0:3' : '1:0');
      expect(seen.filter((x) => x?.startsWith('0:') && x < at)).toEqual([]);
    }, 25_000);

    it('From the top starts again at bar 1', async () => {
      render(<LyricsViewer />);
      act(() => openLyrics(fast()));
      await playTo('0:2');
      press('Pause');
      await screen.findByTestId('practice-paused');
      await quiet();
      press('From the top');
      expect(await screen.findByTestId('practice-countin')).toBeTruthy();
      expect(document.querySelector('[data-practice-first]')).not.toBeNull();
      await waitFor(() => expect(litLine()).toBe('0:0'), { timeout: 8000, interval: 20 });
      expect(document.activeElement).toBe(document.querySelector('[data-practice-tempo]'));
    }, 25_000);

    it('two quick taps pause, and stay paused; stopped while Resume counts in, it is paused there again', async () => {
      render(<LyricsViewer />);
      act(() => openLyrics(fast()));
      await playTo('0:2');
      const button = document.querySelector<HTMLElement>('[data-practice-tempo]')!;
      fireEvent.click(button);
      fireEvent.click(button);
      const place = (await screen.findByTestId('practice-paused')).textContent;
      expect(screen.queryByTestId('practice-countin')).toBeNull();
      await quiet();
      press('Resume');
      await screen.findByTestId('practice-countin');
      // Longer than the guard against a second tap: two bars.
      fireEvent.click(screen.getByRole('button', { name: '2 bars' }));
      await quiet();
      const stopIt = screen.getByRole('button', { name: 'Stop the count-in' });
      fireEvent.click(stopIt);
      expect((await screen.findByTestId('practice-paused')).textContent).toBe(place);
      expect(document.activeElement).toBe(button);
      // The second of two quick taps lands on what took the first one's place: it is not From the top.
      press('From the top');
      expect((await screen.findByTestId('practice-paused')).textContent).toBe(place);
      expect(screen.queryByTestId('practice-countin')).toBeNull();
      const { setPracticeCountIn } = await import('@/lib/practiceCountIn');
      act(() => setPracticeCountIn({ bars: null }));
    }, 25_000);

    it('in a section with its own tempo, the count-in back is at that tempo', async () => {
      render(<LyricsViewer />);
      act(() => openLyrics({ ...fast(), lyrics: ['# Verse', 'Ferry lights across the water', '# Chorus = 240', 'Hold the rail and sing it', 'Hold the rail and sing it home'].join('\n') }));
      await playTo('1:0');
      press('Pause');
      expect((await screen.findByTestId('practice-paused')).textContent).toMatch(/Chorus.* · Bar [1-4]/);
      await quiet();
      press('Resume');
      expect((await screen.findByTestId('practice-countin')).textContent).toContain('240 BPM');
      // Count-in off, paused there: the choice to switch it back on says that tempo too.
      const { setPracticeCountIn } = await import('@/lib/practiceCountIn');
      fireEvent.click(screen.getByRole('button', { name: 'Count-in off' }));
      await quiet(600);
      press('Pause');
      await screen.findByTestId('practice-paused');
      expect(screen.getByTestId('practice-countin').textContent).toContain('240 BPM');
      act(() => setPracticeCountIn({ bars: null }));
    }, 25_000);

    it('the same song again, next in the setlist, starts clean', async () => {
      const at = (index: number) => ({ ...fast(), queue: { index, total: 2, name: 'Rooftop set', next: null } }) as LyricsDoc;
      render(<LyricsViewer />);
      act(() => openLyrics(at(0)));
      await playTo('0:1');
      press('Pause');
      await screen.findByTestId('practice-paused');
      act(() => openLyrics(at(1)));
      await waitFor(() => expect(screen.queryByTestId('practice-paused')).toBeNull());
      expect(screen.getByRole('button', { name: PLAY })).toBeTruthy();
    }, 25_000);

    it('with the count-in off, Resume starts at that bar at once', async () => {
      const { setPracticeCountIn } = await import('@/lib/practiceCountIn');
      act(() => setPracticeCountIn({ bars: 0 }));
      render(<LyricsViewer />);
      act(() => openLyrics(fast()));
      await playTo('0:1');
      press('Pause');
      await screen.findByTestId('practice-paused');
      // Paused too, the count-in can be switched back on.
      expect(screen.getByRole('button', { name: 'Count-in off' }).getAttribute('aria-pressed')).toBe('true');
      await quiet();
      press('Resume');
      expect(document.querySelector('[data-practice-tempo="pause"]')).not.toBeNull();
      await waitFor(() => expect(litLine()).toBe('0:2'), { timeout: 5000, interval: 20 });
      act(() => setPracticeCountIn({ bars: null }));
    }, 25_000);

    it('the BPM changed while paused: Resume counts in at the new one, at the same place', async () => {
      render(<LyricsViewer />);
      act(() => openLyrics(fast()));
      await playTo('0:2');
      press('Pause');
      const place = (await screen.findByTestId('practice-paused')).textContent;
      act(() => openLyrics(doc({ audio: null, bpm: 240 })));
      expect((await screen.findByTestId('practice-paused')).textContent).toBe(place);
      await quiet();
      press('Resume');
      expect((await screen.findByTestId('practice-countin')).textContent).toContain('240 BPM');
      // Two bars instead of one: still to the same place.
      fireEvent.click(screen.getByRole('button', { name: '2 bars' }));
      expect((await screen.findByTestId('practice-countin')).textContent).toMatch(/Bar 1 of 2/);
      expect(document.querySelector('[data-practice-first]')).toBeNull();
      await quiet();
      press('Stop the count-in');
      expect((await screen.findByTestId('practice-paused')).textContent).toBe(place);
      const { setPracticeCountIn } = await import('@/lib/practiceCountIn');
      act(() => setPracticeCountIn({ bars: null }));
    }, 25_000);

    it('another song, or the recording starting, forgets the pause', async () => {
      render(<LyricsViewer />);
      act(() => openLyrics(doc({ bpm: 480 })));
      await playTo('0:1');
      press('Pause');
      await screen.findByTestId('practice-paused');
      playing(9);
      await waitFor(() => expect(screen.queryByTestId('practice-paused')).toBeNull());
      act(() => player.set({ track: null, ref: null, status: 'idle', position: 0 }));
      expect(screen.getByRole('button', { name: PLAY })).toBeTruthy();
      expect(litLine()).toBeNull();
    }, 25_000);
  });

  it('no BPM and no recording: no Play, just the reader', () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null, bpm: null })));
    expect(screen.queryByRole('button', { name: /^Play at/ })).toBeNull();
  });

  it('the recording starting stops the BPM run (the recording is the clock again)', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    // The recording isn't loaded: Play at the BPM is offered.
    fireEvent.click(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' }));
    expect(await screen.findByTestId('practice-countin')).toBeTruthy();
    playing(9);
    await waitFor(() => expect(screen.queryByTestId('practice-countin')).toBeNull());
    expect(screen.queryByRole('button', { name: /^Play at/ })).toBeNull();
    await waitFor(() => expect(litLine()).toBe('0:2'));
  });
});

describe('Codex review 12-18: Practice holds up', () => {
  const beatLight = () => document.querySelector('body > div.pointer-events-none.fixed.inset-0');

  it('#1 a stored chart with broken bars doesn’t break the reader: the lyrics still follow', async () => {
    view('lyrics');
    const broken = { v: 1, source: 'ireal', title: 'Ferry Lights', sections: [{ label: 'Verse', bars: [{}] }] } as unknown as SongChart;
    render(<LyricsViewer />);
    act(() => openLyrics(doc({}, { chart: broken })));
    playing(9);
    await waitFor(() => expect(litLine()).toBe('0:2'));
    expect(screen.getByText('Ferry lights across the water')).toBeTruthy();
  });

  it.each(['old', 'new'].flatMap((page) => BROKEN_CHARTS.flatMap(([name, chart]) => (['lyrics', 'chords', 'structure'] as const).map((v) => [name, v, page, chart] as const))))(
    '#1 %s, on %s (the %s page): drawn, and the lyrics followed',
    async (_n, v, page, chart) => {
      localStorage.setItem('bw-song-page-v2', page === 'new' ? 'on' : 'off');
      view(v);
      render(<LyricsViewer />);
      act(() => openLyrics(doc({}, { chart: asSongChart(chart) })));
      playing(9);
      if (v === 'structure') await waitFor(() => expect(document.querySelector('[data-chart-section], [data-cell]')).not.toBeNull());
      else await waitFor(() => expect(litLine()).toBe('0:2'));
      cleanup();
      // As stored, straight from a screen that didn't open it: the same.
      render(<LyricsViewer />);
      act(() => openLyrics(doc({}, { chart: chart as unknown as SongChart })));
      if (v !== 'structure') await waitFor(() => expect(litLine()).toBe('0:2'));
      expect(document.querySelector(v === 'structure' ? '[data-chart-section], [data-cell]' : '[data-line="0:0"]')).not.toBeNull();
    },
  );

  it('#2 a fermata doesn’t stop the follow: the recording goes on, so does the lit bar', async () => {
    view('structure');
    const chart: SongChart = {
      v: 1,
      source: 'ireal',
      title: 'Ferry Lights',
      time: '4/4',
      sections: [{ label: 'A', bars: [{ chords: ['C'], fermata: true }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }] }],
    };
    render(<LyricsViewer />);
    act(() => openLyrics(doc({}, { chart, lyrics: '' })));
    // 120 BPM, bar 1 at 0: a bar every 2 s. 4.5 s is bar 3, past the fermata on bar 1.
    playing(4.5);
    await waitFor(() => expect(document.querySelector('[data-cell][data-follow-now]')?.getAttribute('data-cell')).toBe('0:2'));
  });

  it('#3 another recording of this song in the player (replaced since) is not followed', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    playing(9, 'song-1', 'https://example.com/old-take.mp3');
    await new Promise((r) => setTimeout(r, 150));
    expect(lit()).toEqual([]);
    playing(9);
    await waitFor(() => expect(litLine()).toBe('0:2'));
  });

  it('#4 line timing saved a moment ago (not yet in the song list) is the one followed', async () => {
    // Synced: the second line comes after one bar (2 s), not two.
    const lyrics = normalizeLyrics(LYRICS);
    timing.loadPracticeTiming.mockResolvedValue({ lineTiming: timingFromBars(lyrics, [1, 3, 2, 2, 2, 2], 4), fresh: true });
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    // 2.3 s: synced, the second line (from 2 s); as estimated it would still be the first (until 4 s).
    playing(2.3);
    await waitFor(() => expect(litLine()).toBe('0:1'), { timeout: 1000 });
  });

  it('#5 offline, the tempo map kept on this device is used (the timing loader gets the recording)', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    playing(1);
    await waitFor(() => expect(timing.loadPracticeTiming).toHaveBeenCalledWith({ songId: 'song-1', audio: FERRY, userId: 'me' }));
  });

  it('#6 a recording waiting for data doesn’t run ahead and jump back', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    // 3.9 s: the next line is at 4 s. The file stalls right there.
    playing(3.9);
    act(() => player.set({ stalled: true }));
    const seen = new Set<string | null>();
    for (let i = 0; i < 40; i++) {
      seen.add(litLine());
      await new Promise((r) => setTimeout(r, 15));
    }
    expect(seen.has('0:1')).toBe(false);
    // The data comes: it goes on from there.
    act(() => player.set({ stalled: false }));
    await waitFor(() => expect(litLine()).toBe('0:1'), { timeout: 1500 });
  });

  it('#8 the reader opened from the mini player over a BPM run stops it: no beat light left behind', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null })));
    fireEvent.click(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' }));
    expect(await screen.findByTestId('practice-countin')).toBeTruthy();
    await waitFor(() => expect(beatLight()).not.toBeNull());
    // The mini player's Lyrics: the same song, no Practice.
    act(() => openLyrics({ ...doc({ audio: null }), practice: undefined }));
    await waitFor(() => expect(beatLight()).toBeNull());
    expect(screen.queryByTestId('practice-countin')).toBeNull();
    await new Promise((r) => setTimeout(r, 200));
    expect(beatLight()).toBeNull();
  });

  it('#9 a long section on the chord chart: the chord being played is scrolled to, not the section’s top', async () => {
    view('structure');
    const tops: number[] = [];
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('bw-reader-body') ? 4000 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('bw-reader-body') ? 600 : 0;
    });
    const rect = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 390, width: 390, height, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const sec = this.getAttribute('data-structure-section');
      if (sec != null) return rect(100 + Number(sec) * 2400, 2300);
      const chord = this.getAttribute('data-chord');
      const box = this.closest('[data-structure-section]');
      if (chord != null && box) return rect(100 + Number(box.getAttribute('data-structure-section')) * 2400 + 80 + Number(chord) * 150, 60);
      return rect(0, 0);
    });
    HTMLElement.prototype.scrollTo = function (this: HTMLElement, opts?: ScrollToOptions | number) {
      if (this.classList.contains('bw-reader-body') && typeof opts === 'object') tops.push(opts.top ?? 0);
    } as typeof HTMLElement.prototype.scrollTo;
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    (document.querySelector('.bw-reader-body') as HTMLElement).style.overflowY = 'auto';
    playing(9);
    await waitFor(() => expect(document.querySelector('[data-structure-section="0"] [data-follow-chord="now"]')).not.toBeNull());
    const i = Number(document.querySelector('[data-structure-section="0"] [data-follow-chord="now"]')!.getAttribute('data-chord'));
    expect(i).toBeGreaterThan(1);
    await waitFor(() => expect(tops[tops.length - 1]).toBe(100 + 80 + i * 150 - 600 / 3));
  });
});

describe('Codex review 12-18, round 2', () => {
  const beatLight = () => document.querySelector('body > div.pointer-events-none.fixed.inset-0');
  afterEach(() => __setAppFlagsForTest({ follow_tempo: true }));

  it('#3 bar 1 saved for the recording before (its tempo map names another file) is not used on the new one', async () => {
    const old = { v: 1, audio: audioKey('https://example.com/old-take.mp3'), source: 'tap', segments: [{ at: 0, bpm: 120 }] };
    timing.loadPracticeTiming.mockResolvedValue({ tempoMap: old, firstDownbeatMs: 5000, fresh: true });
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    // 4.5 s into the new file: the second line (from 4 s), not "before bar 1" (5 s on the old take).
    playing(4.5);
    // Once the timing has come (a moment after opening), still the second line.
    await waitFor(() => expect(timing.loadPracticeTiming).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 300));
    expect(litLine()).toBe('0:1');
  });

  it('#4 lines synced on chords-over-words lyrics are followed as tapped in the merged reader', async () => {
    const raw = ['# Verse', 'C        G', 'Ferry lights across the water', 'F          C', 'Staten Island fading slow', 'Am       F', 'Every horn a little louder'].join('\n');
    // As stored: chord row, line, chord row, line…; the second sung line from bar 2 (2 s), not bar 3.
    timing.loadPracticeTiming.mockResolvedValue({ lineTiming: timingFromBars(raw, [0, 1, 0, 3, 0, 2], 4), fresh: true });
    render(<LyricsViewer />);
    act(() => openLyrics(doc({}, { lyrics: raw })));
    playing(2.3);
    await waitFor(() => expect(litLine()).toBe('0:1'), { timeout: 1000 });
  });

  it('#7 the follow switched off by the band’s app settings mid-run: the BPM run and its beat light stop', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null })));
    fireEvent.click(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' }));
    await waitFor(() => expect(beatLight()).not.toBeNull());
    act(() => __setAppFlagsForTest({ follow_tempo: false }));
    await waitFor(() => expect(beatLight()).toBeNull());
    expect(screen.queryByTestId('practice-countin')).toBeNull();
    act(() => __setAppFlagsForTest({ follow_tempo: true }));
    await new Promise((r) => setTimeout(r, 150));
    expect(beatLight()).toBeNull();
  });
});

describe('Codex review 12-18, round 3', () => {
  it('#3 offline, a Live pack kept after bar 1 was moved back to the start: the pack’s bar 1, not the song list’s', async () => {
    // The pack leaves out a bar 1 at 0 ms; the song list on this device still has the old 5 s.
    timing.loadPracticeTiming.mockResolvedValue({ tempoMap: null, firstDownbeatMs: null, fresh: false });
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ firstDownbeatMs: 5000 })));
    playing(4.5);
    await waitFor(() => expect(timing.loadPracticeTiming).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 300));
    expect(litLine()).toBe('0:1');
  });

  it('#5 Play at the BPM pauses another song’s recording playing in the mini player', async () => {
    act(() => player.set({ track: { id: 'song-2', title: 'Harbor Lights' }, ref: 'https://example.com/harbor.mp3', status: 'playing', position: 30, duration: 200 }));
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null })));
    fireEvent.click(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' }));
    expect(await screen.findByTestId('practice-countin')).toBeTruthy();
    expect(player.get()).toMatchObject({ status: 'paused', track: { id: 'song-2' } });
  });

  it('round 4 #3 a recording asked to resume but still buffering ("paused" until it plays) is paused too', async () => {
    act(() => player.set({ track: { id: 'song-2', title: 'Harbor Lights' }, ref: 'https://example.com/harbor.mp3', status: 'paused', position: 30, duration: 200 }));
    const before = player.pauses;
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null })));
    fireEvent.click(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' }));
    expect(player.pauses).toBe(before + 1);
  });
});

