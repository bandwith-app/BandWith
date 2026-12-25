/** Case 19 (offline, Dec 24): the setlist changed on the gig's page waits, and the page shows it. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  getSafeUser: async () => ({ data: { user: { id: 'u-1' } } }),
  supabase: { auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: null } }) } },
}));
import { keepNewGigSetlist, waitingGigSetlist, withWaitingSongs } from '../gigSetlistKept';
import { saveSetlistOrQueue } from '../repertoireQueue';
import { getPendingMutations, setOfflineQueueUser } from '../syncQueue';
import { reportNetworkStatus } from '../networkState';

const s = (song_id: string, title: string, set_number = 1) => ({ song_id, title, set_number });
const base = { bandId: 'b1', name: 'Rooftop setlist', clientId: 'new-1' };

beforeEach(() => {
  localStorage.clear();
  setOfflineQueueUser('u-1');
  reportNetworkStatus(false);
});

describe('a gig’s setlist with no signal', () => {
  it('a gig with none: one new setlist, however many times it is changed', async () => {
    await keepNewGigSetlist('g1', { ...base, songs: [s('a', 'Valerie')] }, 'u-1');
    await keepNewGigSetlist('g1', { ...base, songs: [s('a', 'Valerie'), s('b', 'Superstition', 2)] }, 'u-1');
    const queue = await getPendingMutations();
    expect(queue).toHaveLength(1);
    expect(queue[0].payload.extras.setlist).toMatchObject({ clientId: 'new-1', earlier: [[{ song_id: 'a' }]] });
    expect(await waitingGigSetlist('g1')).toEqual({ id: 'new-1', songs: [s('a', 'Valerie'), s('b', 'Superstition', 2)] });
  });
  it('another gig’s is not this one’s', async () => {
    await keepNewGigSetlist('g1', { ...base, songs: [s('a', 'Valerie')] }, 'u-1');
    expect(await waitingGigSetlist('g2')).toBeNull();
  });
  it('one it has: the songs wait, its own name is left as it is', async () => {
    const out = await saveSetlistOrQueue({ setlistId: 'sl-1', bandId: 'b1', name: 'Rooftop setlist', keepName: true, songs: [s('b', 'Superstition')], owner: 'u-1' });
    expect(out.queued).toBe(true);
    const [m] = await getPendingMutations();
    expect(m.payload).toMatchObject({ setlistId: 'sl-1', keepName: true });
    expect(await waitingGigSetlist('g1', 'sl-1')).toMatchObject({ id: 'sl-1', songs: [{ song_id: 'b', title: 'Superstition' }] });
  });
  it('the page: the songs there keep all they have, the new order and the new one show', () => {
    const shown = [{ songId: 'a', title: 'Valerie', key: 'Eb', setNumber: 1 }, { songId: 'c', title: 'Sir Duke', key: 'B', setNumber: 1 }];
    expect(withWaitingSongs(shown, { songs: [s('b', 'Superstition'), s('a', 'Valerie', 2)] })).toEqual([
      { songId: 'b', title: 'Superstition', artist: undefined, setNumber: 1 },
      { songId: 'a', title: 'Valerie', key: 'Eb', setNumber: 2 },
    ]);
    expect(withWaitingSongs(shown, null)).toBe(shown);
  });
});
