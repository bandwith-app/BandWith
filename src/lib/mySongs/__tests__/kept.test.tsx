import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ space: 'space-1' as string | null, links: [] as unknown[] | null, who: 'me' }));
vi.mock('../../services/mySongs', () => ({
  MY_SONGS_CHANGED: 'bw-my-songs-changed',
  mySongsChanged: () => window.dispatchEvent(new Event('bw-my-songs-changed')),
  getMySpace: vi.fn(async () => ({ data: m.space && { id: m.space }, error: null })),
  getSongLinks: vi.fn(async () => ({ data: m.links, error: null })),
}));
const taken = vi.hoisted(() => [] as string[]);
vi.mock('../../regiaAudio', () => ({ removeSavedAudio: async (ref: string) => !!taken.push(ref) }));
vi.mock('../../sessionUser', () => ({ sessionUserId: async () => m.who }));
import { getMySpace } from '../../services/mySongs';
import { keepLinks, keepMySpace, keptLinks, keptMySpace, useMySpaceId } from '../kept';

beforeEach(() => {
  localStorage.clear();
  taken.length = 0;
  vi.mocked(getMySpace).mockClear();
  Object.assign(m, { space: 'space-1', links: [{ id: 'l' }], who: 'me' });
});
afterEach(cleanup);

describe('My songs kept on this device', () => {
  it('the round is told my place, and where my songs stand is kept with it', async () => {
    const { result } = renderHook(() => useMySpaceId('me', true));
    await waitFor(() => expect(result.current).toBe('space-1'));
    await waitFor(async () => expect(await keptLinks('me', 'space-1')).toEqual([{ id: 'l' }]));
    expect(getMySpace).toHaveBeenCalledWith(false); // never made for the round
  });
  it('no signal: the place known here', async () => {
    await keepMySpace('me', 'space-1');
    m.space = null;
    const { result } = renderHook(() => useMySpaceId('me', true));
    await waitFor(() => expect(result.current).toBe('space-1'));
  });
  it('my first song: the round hears of the place without opening the app again', async () => {
    m.space = null;
    const { result } = renderHook(() => useMySpaceId('me', true));
    await act(async () => undefined);
    expect(result.current).toBeNull();
    m.space = 'space-2';
    await act(async () => keepMySpace('me', 'space-2')); // as the Repertoire does when it makes it
    await waitFor(() => expect(result.current).toBe('space-2'));
  });
  it('switched off: nothing is asked; signed out meanwhile: nothing is left', async () => {
    renderHook(() => useMySpaceId('me', false));
    expect(getMySpace).not.toHaveBeenCalled();
    m.who = 'someone';
    await keepMySpace('me', 'space-1');
    expect(await keptMySpace('me')).toBeNull();
  });

  it('out of a band: its recordings, saved here to play with my songs, go from this device', async () => {
    const link = (id: string, audio: string | null, member = true) => ({ id, song_id: `mine-${id}`, member, files: member ? { audio_url: audio, chart_url: null, score: false } : null }) as never;
    await keepLinks('me', 'space-1', [link('a', 'sb://song-files/v/one.mp3'), link('b', 'sb://song-files/v/two.mp3'), link('c', 'sb://song-files/o/three.mp3'), link('d', 'sb://song-files/o/four.mp3')]);
    expect(taken).toEqual([]);
    // Velvet Static (v) is left; Night Owls (o) still lends one, and I deleted my copy of the other: it stays the band's to play.
    await keepLinks('me', 'space-1', [link('a', null, false), link('b', null, false), link('c', 'sb://song-files/o/three.mp3')]);
    expect(taken).toEqual(['sb://song-files/v/one.mp3', 'sb://song-files/v/two.mp3']);
    expect(await keptLinks('me', 'space-1')).toHaveLength(3);
  });
  it('a recording two bands lend me stays while one of them does', async () => {
    const both = (id: string, member: boolean) => ({ id, song_id: 'mine', member, files: member ? { audio_url: 'https://example.com/take.mp3', chart_url: null, score: false } : null }) as never;
    await keepLinks('me', 'space-1', [both('a', true), both('b', true)]);
    await keepLinks('me', 'space-1', [both('a', false), both('b', true)]);
    expect(taken).toEqual([]);
  });
});
