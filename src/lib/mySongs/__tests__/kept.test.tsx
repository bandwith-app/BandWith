import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ space: 'space-1' as string | null, links: [] as unknown[] | null, who: 'me' }));
vi.mock('../../services/mySongs', () => ({
  MY_SONGS_CHANGED: 'bw-my-songs-changed',
  mySongsChanged: () => window.dispatchEvent(new Event('bw-my-songs-changed')),
  getMySpace: vi.fn(async () => ({ data: m.space && { id: m.space }, error: null })),
  getSongLinks: vi.fn(async () => ({ data: m.links, error: null })),
}));
vi.mock('../../sessionUser', () => ({ sessionUserId: async () => m.who }));
import { getMySpace } from '../../services/mySongs';
import { keepMySpace, keptLinks, keptMySpace, useMySpaceId } from '../kept';

beforeEach(() => {
  localStorage.clear();
  vi.mocked(getMySpace).mockClear();
  Object.assign(m, { space: 'space-1', links: [{ id: 'l' }], who: 'me' });
});
afterEach(cleanup);

describe('My songs kept on this device', () => {
  it('the round is told my place, and where my songs stand is kept with it', async () => {
    const { result } = renderHook(() => useMySpaceId('me', true));
    await waitFor(() => expect(result.current).toBe('space-1'));
    // keepLinks reads the offline code only then: alone, with nothing loaded yet, that takes over a second.
    await waitFor(async () => expect(await keptLinks('me', 'space-1')).toEqual([{ id: 'l' }]), { timeout: 8000 });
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
});
