/**
 * Case 57 (12-20 feedback, L-B14 DF13): "To practice" opens the song for
 * real. Before, with no network the page closed and nothing opened (from
 * Home nothing happened at all); on a slow network the song showed up later
 * with no sign of life. Now: the reader opens at once with "Loading…", then
 * the song; with no network the copy saved on this phone ("Offline copy");
 * with no copy either, it says why, and Try again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const read = vi.hoisted(() => ({ answer: null as null | (() => Promise<{ data: unknown; error: unknown }>) }));
vi.mock('../supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => read.answer!(),
        }),
      }),
    }),
  },
  isDemoMode: false,
}));
const kept = vi.hoisted(() => ({ songs: null as null | Array<Record<string, unknown>> }));
vi.mock('../offline/repertoire', () => ({
  readRepertoire: async () => (kept.songs ? { songs: kept.songs, setlists: [], savedAt: 0 } : null),
}));

import { openPracticeSong as openSongPage } from '../practiceOpen';
import { closeLyrics, currentLyricsDoc } from '../lyrics';

const FERRY = { id: 's2', band_id: 'band-1', title: 'Ferry Lights', lyrics: 'Ferry lights across the water', bpm: 120, notes: null };
const offline = { message: 'TypeError: Failed to fetch', code: '' };

beforeEach(() => {
  kept.songs = null;
});
afterEach(() => closeLyrics());

describe('57 the song to practice really opens', () => {
  it('online: the song, ready to practice', async () => {
    read.answer = async () => ({ data: FERRY, error: null });
    expect(await openSongPage('s2', 'band-1', { title: 'Ferry Lights', userId: 'me' })).toBe(true);
    expect(currentLyricsDoc()).toMatchObject({ title: 'Ferry Lights', lyrics: 'Ferry lights across the water' });
    expect(currentLyricsDoc()?.practice?.bpm).toBe(120);
    expect(currentLyricsDoc()?.loading).toBeFalsy();
  });

  it('a slow network: the reader is there at once, saying it is loading', async () => {
    let answer!: (v: { data: unknown; error: unknown }) => void;
    read.answer = () => new Promise((r) => (answer = r));
    const done = openSongPage('s2', 'band-1', { title: 'Ferry Lights', userId: 'me' });
    await Promise.resolve();
    expect(currentLyricsDoc()).toMatchObject({ title: 'Ferry Lights', loading: true });
    answer({ data: FERRY, error: null });
    expect(await done).toBe(true);
    expect(currentLyricsDoc()?.loading).toBeFalsy();
  });

  it('no network: the copy saved on this phone, marked Offline copy', async () => {
    read.answer = async () => ({ data: null, error: offline });
    kept.songs = [FERRY];
    expect(await openSongPage('s2', 'band-1', { title: 'Ferry Lights', userId: 'me' })).toBe(true);
    expect(currentLyricsDoc()).toMatchObject({ title: 'Ferry Lights', offline: true, lyrics: 'Ferry lights across the water' });
  });

  it('no network and no copy: it says why and offers Try again, never closes silently', async () => {
    read.answer = async () => ({ data: null, error: offline });
    expect(await openSongPage('s2', 'band-1', { title: 'Ferry Lights', userId: 'me' })).toBe(false);
    const doc = currentLyricsDoc();
    expect(doc?.title).toBe('Ferry Lights');
    expect(doc?.failed).toMatch(/isn’t saved on this device/);
    expect(doc?.loading).toBeFalsy();
    expect(typeof doc?.retry).toBe('function');
  });
});
