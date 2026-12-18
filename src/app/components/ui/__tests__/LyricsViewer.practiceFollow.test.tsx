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
const tempoMaps = vi.hoisted(() => ({ loadTempoMap: vi.fn(async () => ({ tempoMap: null, firstDownbeatMs: null, error: null })) }));
vi.mock('@/lib/services/tempoMaps', () => tempoMaps);

// The mini player, driven by the test: what is loaded, and where the recording is.
const player = vi.hoisted(() => {
  type S = { track: { id: string; title: string } | null; status: 'idle' | 'loading' | 'playing' | 'paused' | 'error'; position: number; duration: number; error: null; sourceUrl: null };
  let state: S = { track: null, status: 'idle', position: 0, duration: 0, error: null, sourceUrl: null };
  /** Seconds into the file at `since` (performance.now), moving while playing. */
  let clock = { at: 0, since: 0 };
  const listeners = new Set<() => void>();
  const pos = () => clock.at + (state.status === 'playing' ? (performance.now() - clock.since) / 1000 : 0);
  return {
    listeners,
    get: () => state,
    set: (patch: Partial<S>) => {
      if (patch.position != null) clock = { at: patch.position, since: performance.now() };
      else if (patch.status) clock = { at: pos(), since: performance.now() };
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
      return s.track ? { trackId: s.track.id, position: player.pos(), playing: s.status === 'playing' } : null;
    },
    togglePlay: () => player.set({ status: player.get().status === 'playing' ? 'paused' : 'playing' }),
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
  practice: { bpm: 120, timeSignature: '4/4', audio: 'https://example.com/ferry.mp3', ...over },
  ...docOver,
});

const playing = (at: number, id = 'song-1') => act(() => player.set({ track: { id, title: 'Ferry Lights' }, status: 'playing', position: at, duration: 24 }));
const lit = () => Array.from(document.querySelectorAll('[data-follow-now]')).map((el) => el.getAttribute('data-line') ?? `s${el.getAttribute('data-structure-section')}`);
const litLine = () => document.querySelector('[data-line][data-follow-now]')?.getAttribute('data-line') ?? null;
const view = (v: 'lyrics' | 'chords' | 'structure') => localStorage.setItem('bw-song-view', v);

beforeEach(() => {
  localStorage.clear();
  view('chords');
  tempoMaps.loadTempoMap.mockClear();
});
afterEach(() => {
  act(() => closeLyrics());
  act(() => player.set({ track: null, status: 'idle', position: 0 }));
  cleanup();
  vi.restoreAllMocks();
});

describe('Practice: the reader follows the recording', () => {
  it('lights the line the recording is on, follows a seek, and lets go on pause', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    playing(1);
    await waitFor(() => expect(litLine()).toBe('0:0'));
    // The tempo map and bar 1 come with the song (not in the song row).
    expect(tempoMaps.loadTempoMap).toHaveBeenCalledWith('song-1');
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
    act(() => player.set({ track: { id: 'song-1', title: 'Ferry Lights' }, status: 'playing', position: 7.85, duration: 24 }));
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
    act(() => player.set({ track: { id: 'song-1', title: 'Ferry Lights' }, status: 'playing', position: 17, duration: 30 }));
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
  it('counts in, then follows the song with the beat light; Stop ends both', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null })));
    expect(tempoMaps.loadTempoMap).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' }));
    // Stage's count-in, full screen over the reader.
    expect(await screen.findByRole('dialog', { name: 'Count-in · Ferry Lights' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
    // 1.5 s lead and one bar at 120: bar 1, the first line, lit about 3.5 s later.
    await waitFor(() => expect(litLine()).toBe('0:0'), { timeout: 6000 });
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(lit()).toEqual([]));
    expect(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' })).toBeTruthy();
  }, 10_000);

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
    expect(await screen.findByRole('dialog', { name: 'Count-in · Ferry Lights' })).toBeTruthy();
    playing(9);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Count-in · Ferry Lights' })).toBeNull());
    expect(screen.queryByRole('button', { name: /^Play at/ })).toBeNull();
    await waitFor(() => expect(litLine()).toBe('0:2'));
  });
});
