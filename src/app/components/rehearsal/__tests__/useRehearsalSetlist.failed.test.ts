/**
 * Dec 20 feedback 232: a rehearsal setlist that could not be read showed as
 * "No setlist yet". The hook now says it failed, and can read it again.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const getSetlist = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/songs', () => ({ getSetlist }));

import { useRehearsalSetlist } from '../useRehearsalSetlist';

beforeEach(() => getSetlist.mockReset());

describe('useRehearsalSetlist (232)', () => {
  it('a failed read is "failed", not an empty setlist; retry reads it again', async () => {
    getSetlist.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    const { result } = renderHook(() => useRehearsalSetlist('sl-1'));
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.songs).toEqual([]);

    getSetlist.mockResolvedValueOnce({ data: { songs: [{ id: 'r1', song: { title: 'Harbor Fog' } }] }, error: null });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.songs).toHaveLength(1));
    expect(result.current.failed).toBe(false);
    expect(getSetlist).toHaveBeenCalledTimes(2);
  });

  it('a read that worked with no songs is an empty setlist, not failed', async () => {
    getSetlist.mockResolvedValueOnce({ data: { songs: [] }, error: null });
    const { result } = renderHook(() => useRehearsalSetlist('sl-1'));
    await waitFor(() => expect(getSetlist).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(result.current.failed).toBe(false);
    expect(result.current.songs).toEqual([]);
  });

  it('a song in another key keeps its own too, to say by how much', async () => {
    getSetlist.mockResolvedValueOnce({ data: { songs: [{ id: 'r1', key: 'D', song: { title: 'Harbor Fog', key: 'C' } }, { id: 'r2', key: null, song: { title: 'Night Ferry', key: 'G' } }] }, error: null });
    const { result } = renderHook(() => useRehearsalSetlist('sl-1'));
    await waitFor(() => expect(result.current.songs).toHaveLength(2));
    expect(result.current.songs[0]).toMatchObject({ key: 'D', ownKey: 'C' });
    expect(result.current.songs[1].key).toBe('G');
    expect(result.current.songs[1].ownKey).toBeUndefined();
  });

  it('while it reads, it is loading (never "No setlist yet")', async () => {
    let finish!: (v: unknown) => void;
    getSetlist.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    const { result } = renderHook(() => useRehearsalSetlist('sl-1'));
    expect(result.current.loading).toBe(true);
    await act(async () => finish({ data: { songs: [] }, error: null }));
    expect(result.current.loading).toBe(false);
  });
});
