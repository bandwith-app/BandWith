/**
 * Practice, block 3 of the 12-20 feedback (cases 46, 47, 48, 68): the
 * reader Practice opens is where the song is played, not a page over a
 * player that hides it.
 *
 * - 47: Stop went back to nothing (the player was gone, only "Play at 120
 *   BPM after a count-in" was left), and on the phone it was reachable only
 *   after closing the lyrics. Now Stop goes back to 0:00 and the player
 *   stays, in the reader; a separate X closes it.
 * - 48: the count-in was a black full screen with a giant number and GO,
 *   silent unless switched on elsewhere. Now it is a strip at the top, the
 *   first line already lit, with bars and sound chosen right there.
 * - 68: the strip counts at the tempo the song starts at.
 * - 46: the uploaded score (PDF) is a view like the others.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({
  supabase: { storage: { from: () => ({ createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://files.example/${path}` }, error: null }) }) } },
  isDemoMode: false,
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ selectedBand: { id: 'band-1', members: [] }, isAdmin: true }), useBand: () => ({}) }));
// jsdom draws nothing: a PDF of two pages.
vi.mock('@/lib/pages/store', async (orig) => ({ ...(await orig<object>()), useSongPaper: () => ({ paper: null, ready: true }), pageFile: async (_: unknown, ref: string) => new File(['x'], ref) }));
const opened = vi.hoisted(() => ({ outside: vi.fn(async () => 'opened') }));
vi.mock('@/lib/bandChartOpen', async (orig) => ({ ...(await orig<object>()), openBandChart: opened.outside }));
vi.mock('@/lib/pages/draw', async (orig) => ({
  ...(await orig<object>()),
  openPages: async () => ({ kind: 'picture', url: '', count: 2, w: 100, h: 140, close: () => {} }),
  drawPage: () => ({ canvas: Promise.resolve(null), cancel: () => {} }),
}));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/services/personalLayer', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/personalLayer')>()),
  usePersonalLayer: () => ({ notes: [], files: [] }),
}));
vi.mock('@/lib/services/practiceTiming', () => ({ loadPracticeTiming: vi.fn(async () => null) }));

// The player, driven by the test.
const player = vi.hoisted(() => {
  type S = {
    track: { id: string; title: string } | null;
    ref?: string | null;
    status: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
    position: number;
    duration: number;
    error: null;
    sourceUrl: null;
  };
  let state: S = { track: null, ref: null, status: 'idle', position: 0, duration: 0, error: null, sourceUrl: null };
  const listeners = new Set<() => void>();
  return {
    listeners,
    get: () => state,
    set: (patch: Partial<S>) => {
      state = { ...state, ...patch };
      listeners.forEach((l) => l());
    },
  };
});
vi.mock('@/lib/audioPlayer', async () => {
  const { useSyncExternalStore } = await import('react');
  const idle = { track: null, ref: null, status: 'idle' as const, position: 0, duration: 0 };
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
      return s.track ? { trackId: s.track.id, position: s.position, playing: s.status === 'playing', stalled: false } : null;
    },
    togglePlay: () => player.set({ status: player.get().status === 'playing' ? 'paused' : 'playing' }),
    pausePlayer: () => player.get().status === 'playing' && player.set({ status: 'paused' }),
    rewindPlayer: () => player.get().track && player.set({ status: 'paused', position: 0 }),
    stopPlayer: () => player.set(idle),
    seekTo: (s: number) => player.set({ position: s }),
    playTrack: vi.fn(async () => undefined),
    onPlayerEnded: () => () => undefined,
  };
});

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { playTrack } from '@/lib/audioPlayer';
import { LyricsViewer } from '../LyricsViewer';
import { closeLyrics, openLyrics, type LyricsDoc } from '@/lib/lyrics';
import { __resetCountInPrefs } from '@/lib/countInPrefs';
import { availableViews } from '@/lib/songFormat';
import type { SongChart } from '@/lib/ireal';

const LYRICS = ['# Verse', 'Ferry lights across the water', 'Staten Island fading slow', '# Chorus', 'Hold the rail and sing it', 'Hold the rail and sing it home'].join('\n');
const FERRY = 'https://example.com/ferry.mp3';
const doc = (over: Partial<NonNullable<LyricsDoc['practice']>> = {}, docOver: Partial<LyricsDoc> = {}): LyricsDoc => ({
  songId: 'song-1',
  title: 'Ferry Lights',
  lyrics: LYRICS,
  practice: { bpm: 120, timeSignature: '4/4', audio: FERRY, ...over },
  ...docOver,
});
const reader = () => screen.getByRole('dialog', { name: /Ferry Lights$/ });

beforeEach(() => {
  localStorage.clear();
  __resetCountInPrefs();
});
afterEach(() => {
  act(() => closeLyrics());
  act(() => player.set({ track: null, ref: null, status: 'idle', position: 0, duration: 0 }));
  cleanup();
});

describe('47 Stop goes back to the start and the player stays', () => {
  it('the player is in the reader: Stop goes back to 0:00 and stays, a separate X closes it', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc()));
    act(() => player.set({ track: { id: 'song-1', title: 'Ferry Lights' }, ref: FERRY, status: 'playing', position: 12, duration: 192 }));
    // In the reader itself: on the phone it is reachable without closing the lyrics.
    const bar = within(reader()).getByRole('region', { name: 'Practice player' });
    expect(within(bar).getByText('0:12 / 3:12')).toBeTruthy();
    fireEvent.click(within(bar).getByRole('button', { name: 'Stop' }));
    expect(player.get().track).not.toBeNull();
    expect(player.get().status).toBe('paused');
    await waitFor(() => expect(within(bar).getByText('0:00 / 3:12')).toBeTruthy());
    // Play from the start is the same Play: nothing else to find.
    expect(within(bar).getByRole('button', { name: 'Play' })).toBeTruthy();
    fireEvent.click(within(bar).getByRole('button', { name: 'Close the player' }));
    expect(player.get().track).toBeNull();
  });
});

describe('48 the count-in is a strip at the top, not a black full screen', () => {
  it('counts in a strip inside the reader, the first line already lit, bars and sound chosen there', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null })));
    fireEvent.click(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' }));
    const strip = await within(reader()).findByTestId('practice-countin');
    // No black layer over the song.
    expect(document.querySelector('.bw-countin')).toBeNull();
    expect(document.querySelector('[data-line="0:0"][data-practice-first]')).not.toBeNull();
    const bars = within(strip).getByRole('group', { name: 'Count-in' });
    expect(within(bars).getByRole('button', { name: 'Count-in off' }).getAttribute('aria-pressed')).toBe('false');
    expect(within(bars).getByRole('button', { name: '1 bar' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(bars).getByRole('button', { name: '2 bars' }).getAttribute('aria-pressed')).toBe('false');
    // Sound on by default in Practice (it was silent unless switched on in Live's sheet).
    expect(within(strip).getByRole('button', { name: 'Sound' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(strip).getByRole('button', { name: 'Vibration' })).toBeTruthy();
    // 68: at the tempo the song starts at.
    expect(within(strip).getByText(/120 BPM/)).toBeTruthy();
  });

  it('2 bars is kept on this device for the next Play', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null })));
    fireEvent.click(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' }));
    const strip = await within(reader()).findByTestId('practice-countin');
    fireEvent.click(within(strip).getByRole('button', { name: '2 bars' }));
    expect(within(strip).getByRole('button', { name: '2 bars' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(strip).getByText(/Bar 1 of 2/)).toBeTruthy();
  });
});

describe('48 (review H1) the count-in switched off can be switched back on', () => {
  it('with bars off, the choice is still in the reader: 1 bar turns it back on', async () => {
    const { setPracticeCountIn } = await import('@/lib/practiceCountIn');
    act(() => setPracticeCountIn({ bars: 0 }));
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null })));
    const strip = await within(reader()).findByTestId('practice-countin');
    const bars = within(strip).getByRole('group', { name: 'Count-in' });
    expect(within(bars).getByRole('button', { name: 'Count-in off' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(bars).getByRole('button', { name: '1 bar' }));
    const { getPracticeCountIn } = await import('@/lib/practiceCountIn');
    expect(getPracticeCountIn().bars).toBe(1);
    // Nothing started by choosing: Play still counts in.
    expect(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' })).toBeTruthy();
  });
});

describe('57 (review H2) opening or failed: no "No lyrics" under the message', () => {
  it('loading shows Loading… only; a failed open shows its message, never an empty song', () => {
    render(<LyricsViewer />);
    act(() => openLyrics({ songId: 'song-1', title: 'Ferry Lights', lyrics: '', loading: true }));
    expect(within(reader()).getByText('Loading…')).toBeTruthy();
    expect(within(reader()).queryByText('No lyrics for this song yet.')).toBeNull();
    act(() => openLyrics({ songId: 'song-1', title: 'Ferry Lights', lyrics: '', failed: 'Could not open it.', retry: () => undefined }));
    expect(within(reader()).getByText('Could not open it.')).toBeTruthy();
    expect(within(reader()).queryByText('No lyrics for this song yet.')).toBeNull();
  });
});

describe('52 (review L3) a song that came on by itself starts once', () => {
  it('Stop, then the same song updated: it does not start again', async () => {
    render(<LyricsViewer />);
    const d = doc({ audio: null }, { autoStart: true });
    act(() => openLyrics(d));
    await waitFor(() => expect(document.querySelector('[data-practice-tempo="stop"]')).not.toBeNull());
    fireEvent.click(document.querySelector('[data-practice-tempo="stop"]')!);
    expect(document.querySelector('[data-practice-tempo="play"]')).not.toBeNull();
    act(() => openLyrics({ ...d, notes: 'Band notes arrived' }));
    expect(document.querySelector('[data-practice-tempo="play"]')).not.toBeNull();
    expect(document.querySelector('[data-practice-tempo="stop"]')).toBeNull();
  });
});

describe('Practice setlist (review of #775) gone back to a song that came on by itself', () => {
  it('it starts again', async () => {
    render(<LyricsViewer />);
    const run = () => document.querySelector('[data-practice-tempo="stop"]');
    const d = doc({ audio: null }, { autoStart: true });
    act(() => openLyrics(d));
    await waitFor(() => expect(run()).not.toBeNull());
    act(() => openLyrics({ ...doc(), songId: 'song-2' }));
    await waitFor(() => expect(run()).toBeNull());
    act(() => openLyrics({ ...d }));
    await waitFor(() => expect(run()).not.toBeNull());
  });
});

describe('68 the strip counts at the tempo the song starts at', () => {
  it('an intro marked "= 60" left out of the order: 120 BPM, not 60', async () => {
    const chart: SongChart = {
      v: 1,
      source: 'ireal',
      title: 'Ferry Lights',
      time: '4/4',
      sections: [
        { label: 'Intro = 60', bars: [{ chords: ['G'] }, { chords: ['G'] }] },
        { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['D'] }] },
      ],
    };
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null, arrangement: { v: 1, order: [{ at: 1, label: 'Verse' }] } }, { chart })));
    fireEvent.click(screen.getByRole('button', { name: 'Play at 120 BPM, after a count-in' }));
    const strip = await within(reader()).findByTestId('practice-countin');
    expect(within(strip).getByText(/120 BPM/)).toBeTruthy();
    expect(within(strip).queryByText(/60 BPM/)).toBeNull();
  });
});

describe('46 the score is a view like the others', () => {
  it('a song with an uploaded chart (PDF) offers Score, and shows the file in the reader', async () => {
    expect(availableViews({ lyrics: LYRICS, score: 'sb://song-files/band-1/chart/ferry-chart.pdf' })).toContain('score');
    expect(availableViews({ lyrics: LYRICS })).not.toContain('score');
    render(<LyricsViewer />);
    act(() => openLyrics(doc({}, { score: 'sb://song-files/band-1/chart/ferry-chart.pdf' })));
    fireEvent.click(within(reader()).getByRole('tab', { name: 'Score' }));
    const view = await within(reader()).findByTestId('score-view');
    expect(await within(view).findAllByRole('group', { name: /^Page \d of 2$/ })).toHaveLength(2);
  });
});

describe('a score that is a link to another site (audit of #725, L2)', () => {
  it('is never drawn in the page: it opens outside, one tap away', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({}, { score: 'https://example.com/scores/ferry-chart' })));
    fireEvent.click(within(reader()).getByRole('tab', { name: 'Score' }));
    const view = await within(reader()).findByTestId('score-view');
    expect(await within(view).findByText('This score is a link to another site.')).toBeTruthy();
    expect(view.querySelector('iframe')).toBeNull();
    expect(within(view).getByRole('button', { name: 'Open the score' })).toBeTruthy();
  });
});

// The setup's stand-in can't be made with `new`: every page is near here.
beforeEach(() => void vi.stubGlobal('IntersectionObserver', undefined));
afterEach(() => void vi.unstubAllGlobals());

describe('46 (review M3) a PDF score always has the phone’s own viewer one tap away', () => {
  it('its pages, and Open PDF at their foot', async () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({}, { score: 'sb://song-files/band-1/chart/ferry-chart.pdf' })));
    fireEvent.click(within(reader()).getByRole('tab', { name: 'Score' }));
    const view = await within(reader()).findByTestId('score-view');
    expect(await within(view).findAllByRole('group', { name: /^Page \d of 2$/ })).toHaveLength(2);
    fireEvent.click(within(view).getByRole('button', { name: 'Open PDF' }));
    await waitFor(() => expect(opened.outside).toHaveBeenCalledWith('me', expect.objectContaining({ chart_url: 'sb://song-files/band-1/chart/ferry-chart.pdf' })));
  });
});

describe('52 practicing a setlist: where I am, previous and next, what comes next', () => {
  const queue = { index: 1, total: 3, name: 'Rooftop set', next: 'Valerie' };
  it('the header says where the song is in the setlist; Next says what comes and that it starts by itself', () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({}, { queue })));
    act(() => player.set({ track: { id: 'song-1', title: 'Ferry Lights' }, ref: FERRY, status: 'playing', position: 12, duration: 192 }));
    expect(within(reader()).getByText('2 of 3 · Rooftop set')).toBeTruthy();
    const next = within(reader()).getByTestId('practice-next');
    expect(next).toHaveTextContent('Next: Valerie');
    expect(next).toHaveTextContent('Starts by itself');
    const bar = within(reader()).getByRole('region', { name: 'Practice player' });
    expect(within(bar).getByRole('button', { name: 'Previous song' })).toBeTruthy();
    expect(within(bar).getByRole('button', { name: 'Next song' })).toBeTruthy();
  });

  it('with no recording, previous and next are still there', () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null }, { queue: { ...queue, index: 2, next: null } })));
    expect(within(reader()).getByText('3 of 3 · Rooftop set')).toBeTruthy();
    expect(within(reader()).getByRole('button', { name: 'Previous song' })).toBeTruthy();
    expect(within(reader()).getByRole('button', { name: 'Next song' })).toBeDisabled();
    expect(within(reader()).getByTestId('practice-next')).toHaveTextContent('Last song of the setlist');
  });
});

describe('49 YouTube stays visible next to the lyrics; 50 Spotify has its own player', () => {
  it('a song with only a YouTube link: the video plays small in the reader, the lyrics under it', () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null }, { video: 'https://youtu.be/dQw4w9WgXcQ' })));
    const video = within(reader()).getByTitle('Video · Ferry Lights');
    expect(video.tagName).toBe('IFRAME');
    expect(video.getAttribute('src')).toContain('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(document.querySelector('[data-line="0:0"]')).toHaveTextContent('Ferry lights across the water');
  });

  it('review M5: YouTube in the app (capacitor://localhost) gets the web origin, and Open in YouTube is there', async () => {
    const { youTubeEmbedUrl } = await import('@/lib/recordingLinks');
    const url = youTubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ', 'capacitor://localhost')!;
    expect(url).toContain('origin=https%3A%2F%2Fapp.bandwith.fun');
    expect(url).toContain('widget_referrer=https%3A%2F%2Fapp.bandwith.fun');
    expect(youTubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ', 'https://app.bandwith.fun')).not.toContain('origin=');
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null }, { video: 'https://youtu.be/dQw4w9WgXcQ' })));
    const link = within(reader()).getByRole('link', { name: 'Open in YouTube' });
    expect(link.getAttribute('href')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  });

  it('review M4 + round 2: a YouTube video never folds away while it plays (its sound alone is not allowed)', async () => {
    const { PracticeEmbed } = await import('../PracticePlayer');
    const { rerender } = render(<PracticeEmbed video="https://youtu.be/dQw4w9WgXcQ" title="Ferry Lights" />);
    expect(screen.getByTestId('practice-embed').hasAttribute('data-folded')).toBe(false);
    rerender(<PracticeEmbed video="https://youtu.be/dQw4w9WgXcQ" title="Ferry Lights" folded />);
    const box = screen.getByTestId('practice-embed');
    expect(box.hasAttribute('data-folded')).toBe(false);
    expect(box.getAttribute('aria-hidden')).toBeNull();
    expect(box.hasAttribute('inert')).toBe(false);
    expect(screen.getByTitle('Video · Ferry Lights')).toBeTruthy();
  });

  it('review M4: Spotify’s player folds with the header while reading, still loaded', async () => {
    const { PracticeEmbed } = await import('../PracticePlayer');
    render(<PracticeEmbed spotify="https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC" title="Ferry Lights" folded />);
    expect(screen.getByTestId('practice-embed').hasAttribute('data-folded')).toBe(true);
    expect(screen.getByTitle('Spotify · Ferry Lights')).toBeTruthy();
  });

  it('a song with a Spotify track: Spotify’s own player in the reader', () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({ audio: null }, { spotify: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' })));
    const sp = within(reader()).getByTitle('Spotify · Ferry Lights');
    expect(sp.getAttribute('src')).toBe('https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC');
  });

  it('a recording of its own wins: no video over it', () => {
    render(<LyricsViewer />);
    act(() => openLyrics(doc({}, { video: 'https://youtu.be/dQw4w9WgXcQ' })));
    act(() => player.set({ track: { id: 'song-1', title: 'Ferry Lights' }, ref: FERRY, status: 'playing', position: 12, duration: 192 }));
    expect(within(reader()).queryByTitle('Video · Ferry Lights')).toBeNull();
  });
});

describe('Practice started from the reader', () => {
  it('tells the player the song and its key in this setlist', () => {
    render(<LyricsViewer />);
    const played = { song: { id: 'song-1', audio_url: FERRY }, setKey: 'G' };
    act(() => openLyrics(doc({}, { played } as Partial<LyricsDoc>)));
    fireEvent.click(screen.getByRole('button', { name: /^Practice:/ }));
    expect(vi.mocked(playTrack)).toHaveBeenLastCalledWith(expect.objectContaining(played), FERRY);
  });
});
