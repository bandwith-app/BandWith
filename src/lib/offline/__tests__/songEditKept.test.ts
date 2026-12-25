/** Case 19 (offline, Dec 24): the tempo, count-in and chords of a song set with no signal are kept and sent later. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const save = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  getSafeUser: async () => ({ data: { user: { id: 'u-1' } } }),
  supabase: { auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: null } }) } },
}));
vi.mock('@/lib/songEdit', async (real) => ({ ...(await real<object>()), saveSongEdit: save }));
import type { Song } from '@/lib/services/songs';
import { setDeviceAccount } from '@/lib/deviceAccount';
import { saveSongEditKept, withWaitingEdit } from '../songEditKept';
import { getPendingMutations, setOfflineQueueUser } from '../syncQueue';
import { reportNetworkStatus } from '../networkState';

const song = { id: 's1', band_id: 'b1', title: 'Hudson Line', artist: 'Us', key: 'C', bpm: 100, status: 'ready', lyrics: '[C]Hello again' } as unknown as Song;

beforeEach(() => {
  localStorage.clear();
  setDeviceAccount('u-1');
  setOfflineQueueUser('u-1');
  reportNetworkStatus(true);
  save.mockReset().mockResolvedValue({ saved: { ...song, bpm: 104 } });
});

describe('a song changed on its own page', () => {
  it('online: saved as before', async () => {
    expect((await saveSongEditKept(song, { bpm: '104' })).waits).toBeUndefined();
    expect(await getPendingMutations()).toEqual([]);
  });
  it('no signal: kept, shown at once, and there when it is opened again', async () => {
    reportNetworkStatus(false);
    const res = await saveSongEditKept(song, { bpm: '104' });
    expect(res).toMatchObject({ waits: 'queued', saved: { bpm: 104 } });
    expect(save).not.toHaveBeenCalled();
    expect((await withWaitingEdit(song)).bpm).toBe(104);
  });
  it('the request is lost: kept', async () => {
    save.mockResolvedValue({ error: { message: 'TypeError: Failed to fetch', code: '' } });
    expect((await saveSongEditKept(song, { bpm: '104' })).saved).toMatchObject({ bpm: 104 });
    expect(await getPendingMutations()).toHaveLength(1);
  });
  it('refused: said, not kept', async () => {
    save.mockResolvedValue({ error: { message: 'permission denied', code: '42501' } });
    expect((await saveSongEditKept(song, { bpm: '104' })).error).toBeTruthy();
    expect(await getPendingMutations()).toEqual([]);
  });
});
