import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LISTS_AGE_MS, listOf, usePlaceLists } from '../lists';

const getSongs = vi.fn();
const getSetlists = vi.fn();
const readRepertoire = vi.fn();
vi.mock('@/lib/services/songs', () => ({ getSongs: (...a: unknown[]) => getSongs(...a), getSetlists: (...a: unknown[]) => getSetlists(...a) }));
vi.mock('@/lib/offline/repertoire', () => ({ readRepertoire: (...a: unknown[]) => readRepertoire(...a) }));
const song = (id: string, band_id: string) => ({ id, band_id, title: id, status: 'ready' });

describe('several bands’ lists', () => {
  beforeEach(() => {
    vi.useRealTimers();
    getSongs.mockReset().mockImplementation(async (band: string) => ({ data: [song('new-' + band, band)], error: null }));
    getSetlists.mockReset().mockResolvedValue({ data: [], error: null });
    readRepertoire.mockReset().mockResolvedValue(null);
  });

  it('asks for titles only, except mine, and not again within a minute', async () => {
    const { result, rerender } = renderHook(({ ids }) => usePlaceLists(ids, 'me', 'mine'), { initialProps: { ids: ['mine', 'a', 'b'] } });
    await waitFor(() => expect(listOf(result.current.lists, 'b')?.songs[0].id).toBe('new-b'));
    expect(getSongs.mock.calls).toEqual([['mine', undefined], ['a', { columns: 'list' }], ['b', { columns: 'list' }]]);
    rerender({ ids: ['mine'] });
    rerender({ ids: ['mine', 'a', 'b'] });
    await act(() => result.current.read());
    expect(getSongs).toHaveBeenCalledTimes(3);
    const real = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(real + LISTS_AGE_MS + 1);
    await act(() => result.current.read());
    vi.mocked(Date.now).mockRestore();
    expect(getSongs).toHaveBeenCalledTimes(6);
  });

  it('with no signal shows the copy kept on the device, and says which band has none', async () => {
    getSongs.mockResolvedValue({ data: null, error: new Error('offline') });
    readRepertoire.mockImplementation(async (_u: string, band: string) => (band === 'a' ? { songs: [song('kept', 'a'), { ...song('old', 'a'), status: 'archived' }], setlists: [], savedAt: 1 } : null));
    const { result } = renderHook(() => usePlaceLists(['a', 'b'], 'me'));
    await waitFor(() => expect(result.current.lists.b).toBe('failed'));
    expect(listOf(result.current.lists, 'a')?.songs.map((s) => s.id)).toEqual(['kept']);
    // Back online: it is asked again at once, however recent the copy.
    getSongs.mockImplementation(async (band: string) => ({ data: [song('new-' + band, band)], error: null }));
    await act(() => result.current.read());
    expect(listOf(result.current.lists, 'a')?.songs[0].id).toBe('new-a');
    expect(listOf(result.current.lists, 'b')?.songs[0].id).toBe('new-b');
  });
});
