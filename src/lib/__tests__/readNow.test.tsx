// @vitest-environment jsdom
/** What is read in Live stays as it is while it is read, whatever arrives meanwhile. */
import React from 'react';
import { act, cleanup, render, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ scores: [] as Record<string, unknown>[], pages: [] as Record<string, unknown>[], device: new Map<string, unknown>(), slow: null as Promise<void> | null }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: (table: string) => ({
      select: () => ({
        in: async (_: string, ids: string[]) => {
          await h.slow;
          const rows = table === 'song_scores' ? h.scores.filter((r) => ids.includes(r.song_id as string)) : h.pages.filter((r) => ids.includes(r.chart_ref as string));
          return { data: structuredClone(rows), error: null };
        },
      }),
    }),
    storage: { from: (bucket: string) => ({ download: async () => ({ data: bucket === 'song-scores' ? { arrayBuffer: async () => new TextEncoder().encode('<score-partwise><part id="P1"/></score-partwise>').buffer } : new Blob(['%PDF-1.4'], { type: 'image/jpeg' }), error: null }) }) },
  },
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('@/lib/flags', async (orig) => ({ ...(await orig<object>()), useBandFlag: () => true, resolveFlag: () => true, fetchBandFlags: async () => null }));
vi.mock('@/lib/offline/storage', () => ({
  MY_SPACE_KEY: 'my_space',
  getCacheKey: (u: string, b: string, k: string) => `bw:${u}:${b}:${k}`,
  getOfflineItem: async (k: string) => h.device.get(k) ?? null,
  getOfflineItemStrict: async (k: string) => h.device.get(k) ?? null,
  setOfflineItem: async (k: string, v: unknown) => !!h.device.set(k, v),
  removeOfflineItem: async (k: string) => void h.device.delete(k),
  listOfflineKeys: async (p: string) => [...h.device.keys()].filter((k) => k.startsWith(p)),
}));

import { __resetAppFlagsForTest, __setAppFlagsForTest } from '../appFlags';
import { useBeOnStage } from '../onStage';
import { useReadNow } from '../readNow';
import { keepScores, loadScores, resetScores, useSongScores } from '../score/store';
import { keepPages, loadPapers, resetPages, useSongPaper } from '../pages/store';

const score = (song: string, path: string) => ({ song_id: song, band_id: 'b', path, parts: [], form: null, updated_at: path, song_score_players: [] });
const chart = 'sb://band-files/b/one.pdf';
const pages = (path: string) => ({ song_id: 's1', band_id: 'b', chart_ref: chart, files: [{ path, name: 'x' }], pages: [], starts: [], updated_at: path });
const Reads: React.FC<{ song: string }> = ({ song }) => (useReadNow(song), null);
const Stage: React.FC<{ song: string }> = ({ song }) => (useBeOnStage(), (<Reads song={song} />));

beforeEach(() => {
  Object.assign(h, { scores: [], pages: [], slow: null });
  h.device.clear();
  resetScores();
  resetPages();
  __setAppFlagsForTest({ song_pages: true });
});
afterEach(() => {
  cleanup();
  __resetAppFlagsForTest(null);
});

describe('a digital score', () => {
  const gig = () => renderHook(() => useSongScores('b', ['s1', 's2'])).result;
  const seen = (r: { current: ReadonlyMap<string, { path: string }> }) => ['s1', 's2'].map((s) => r.current.get(s)?.path);
  it('corrected or added while its song is read in Live: that song waits, the others have it; it shows once the song is left', async () => {
    h.scores = [score('s1', 'b/s1/old')];
    const r = gig();
    await waitFor(() => expect(seen(r)).toEqual(['b/s1/old', undefined]));
    const live = render(<Stage song="s1" />);
    h.scores = [score('s1', 'b/s1/new'), score('s2', 'b/s2/new')];
    await act(async () => void (await loadScores('u', 'b', ['s1', 's2'])));
    expect(seen(r)).toEqual(['b/s1/old', 'b/s2/new']);
    live.rerender(<Stage song="s2" />);
    expect(seen(r)).toEqual(['b/s1/new', 'b/s2/new']);
    h.scores = [];
    await act(async () => void (await loadScores('u', 'b', ['s1', 's2'])));
    expect(seen(r)).toEqual([undefined, 'b/s2/new']);
    live.unmount();
    expect(seen(r)).toEqual([undefined, undefined]);
  });
  it('one that has none, and is read, gets one: its page doesn’t change', async () => {
    const r = gig();
    await act(async () => {});
    render(<Stage song="s1" />);
    h.scores = [score('s1', 'b/s1/new')];
    await act(async () => void (await loadScores('u', 'b', ['s1', 's2'])));
    expect(seen(r)).toEqual([undefined, undefined]);
  });
  it('Live opened before the first answer: it shows when that comes, but not once the song is being read', async () => {
    h.scores = [score('s1', 'b/s1/new')];
    render(<Stage song="s1" />);
    const r = gig();
    expect(seen(r)[0]).toBeUndefined();
    await waitFor(() => expect(seen(r)[0]).toBe('b/s1/new'));
    cleanup();
    resetScores();
    h.device.clear();
    let answer!: () => void;
    h.slow = new Promise((ok) => (answer = ok));
    render(<Stage song="s1" />);
    const late = gig();
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3100);
    await act(async () => (answer(), await new Promise((ok) => setTimeout(ok, 20))));
    now.mockRestore();
    expect(seen(late)).toEqual([undefined, undefined]);
  });
  it('the file of the one being read stays too, until the next look after it', async () => {
    h.scores = [score('s1', 'b/s1/old')];
    await keepScores('u', 'b', ['s1']);
    const live = render(<Stage song="s1" />);
    h.scores = [score('s1', 'b/s1/new')];
    await keepScores('u', 'b', ['s1']);
    const files = () => [...h.device.keys()].filter((k) => k.includes('score_file')).map((k) => k.slice(-3)).sort();
    expect(files()).toEqual(['new', 'old']);
    live.unmount();
    await keepScores('u', 'b', ['s1']);
    expect(files()).toEqual(['new']);
  });
  it('asked again and the same: the very same answer, so nothing is drawn again', async () => {
    h.scores = [score('s1', 'b/s1/old')];
    const r = gig();
    await waitFor(() => expect(r.current.size).toBe(1));
    const before = r.current;
    await act(async () => void (await loadScores('u', 'b', ['s1', 's2'])));
    expect(r.current).toBe(before);
  });
  it('out of Live it changes at once', async () => {
    const r = gig();
    render(<Reads song="s1" />);
    h.scores = [score('s1', 'b/s1/new')];
    await act(async () => void (await loadScores('u', 'b', ['s1', 's2'])));
    expect(seen(r)[0]).toBe('b/s1/new');
  });
});

describe('the pages of a score on paper', () => {
  const view = () => renderHook(() => useSongPaper('s1', chart));
  const path = (r: ReturnType<typeof view>) => r.result.current.paper?.files[0]?.path;
  it('changed while they are read in Live: they stay, with their files on the device, until the view goes', async () => {
    h.pages = [pages('b/s1/old')];
    await keepPages('u', [{ songId: 's1', chart }]);
    render(<Stage song="s1" />);
    const r = view();
    await act(async () => {});
    h.pages = [pages('b/s1/new')];
    await act(async () => void (await keepPages('u', [{ songId: 's1', chart }])));
    expect(path(r)).toBe('b/s1/old');
    const files = () => [...h.device.keys()].filter((k) => k.includes('song-pages')).map((k) => k.slice(-3));
    expect(files().sort()).toEqual(['new', 'old']);
    r.unmount();
    const next = view();
    expect(path(next)).toBe('b/s1/new');
    next.unmount();
    await keepPages('u', [{ songId: 's1', chart }]);
    expect(files()).toEqual(['new']);
  });
  it('a slow answer to the first look comes after they are being read: next time', async () => {
    h.pages = [pages('b/s1/old')];
    await loadPapers('u', [chart]);
    vi.useFakeTimers();
    try {
      let answer!: () => void;
      h.slow = new Promise((r) => (answer = r));
      h.pages = [pages('b/s1/new')];
      render(<Stage song="s1" />);
      const r = view();
      await act(async () => void (await vi.advanceTimersByTimeAsync(3100)));
      answer();
      await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
      expect(path(r)).toBe('b/s1/old');
    } finally {
      vi.useRealTimers();
    }
  });
  it('out of Live they change at once', async () => {
    h.pages = [pages('b/s1/old')];
    const r = view();
    await waitFor(() => expect(path(r)).toBe('b/s1/old'));
    h.pages = [pages('b/s1/new')];
    await act(async () => void (await loadPapers('u', [chart])));
    expect(path(r)).toBe('b/s1/new');
  });
});
