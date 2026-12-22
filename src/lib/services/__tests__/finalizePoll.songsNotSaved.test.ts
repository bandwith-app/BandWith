/**
 * Dec 20 feedback, block 4 (E4), case 119: locking in a poll date whose
 * focus songs (or the poll's link to the new rehearsal) were refused still
 * said "Rehearsal scheduled and confirmed!", and the page then said no songs
 * were picked. The rehearsal is made; what was not saved is reported and the
 * songs are kept on the device so the rehearsal page can try again.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

let linkError: { message: string } | null = null;

const query = (table: string) => {
  let op = 'select';
  let payload: any = null;
  const q: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') {
        return (res: (v: unknown) => void) => {
          if (table === 'rehearsal_polls' && op === 'update' && payload?.status === 'confirmed') return res({ data: [{ id: 'p1' }], error: null });
          if (table === 'rehearsal_polls' && op === 'update' && 'confirmed_event_id' in (payload || {})) return res({ data: linkError ? null : [{ id: 'p1' }], error: linkError });
          if (table === 'band_members') return res({ data: [{ user_id: 'admin', role: 'admin' }], error: null });
          return res({ data: [], error: null });
        };
      }
      if (prop === 'single') {
        return async () => {
          if (table === 'rehearsal_poll_options') return { data: { id: 'o1', proposed_date: '2099-12-01', start_time: '20:00' }, error: null };
          return { data: { id: 'p1', band_id: 'b1', title: 'Extra rehearsal', status: 'polling', focus_song_ids: ['s1', 's2', 's3', 's4', 's5', 's6'] }, error: null };
        };
      }
      return (...args: unknown[]) => {
        if (prop === 'update' || prop === 'insert' || prop === 'delete' || prop === 'upsert') {
          op = String(prop);
          payload = args[0];
        }
        return q;
      };
    },
  });
  return q;
};

vi.mock('@/lib/supabase', () => ({
  supabase: { from: (t: string) => query(t), rpc: vi.fn(async () => ({ data: [], error: null })) },
  getSafeUser: async () => ({ data: { user: { id: 'admin' } } }),
}));
vi.mock('../supabase', () => ({
  supabase: { from: (t: string) => query(t), rpc: vi.fn(async () => ({ data: [], error: null })) },
  getSafeUser: async () => ({ data: { user: { id: 'admin' } } }),
}));

const createEvent = vi.fn(async () => ({ data: { id: 'e1' }, error: null }));
const createSetlist = vi.fn();
vi.mock('../events', () => ({ createEvent: (...a: unknown[]) => (createEvent as any)(...a) }));
vi.mock('../bandMemberFees', () => ({ attachMemberFees: async (rows: unknown[]) => rows }));
vi.mock('../songs', () => ({ createSetlist: (...a: unknown[]) => createSetlist(...a), deleteSetlist: vi.fn(async () => ({ error: null })) }));
vi.mock('../notifications', () => ({ createBulkNotifications: vi.fn(async () => ({ error: null })) }));

import { finalizePollIntoRehearsal } from '../rehearsalPolls';
import { pollSongsWaiting, forgetPollSongs } from '@/lib/pollSongsRetry';
import { setDeviceAccount } from '@/lib/deviceAccount';

setDeviceAccount('me');

const args = { pollId: 'p1', winningOptionId: 'o1', bandId: 'b1', location: 'Blackbox Studios', adminId: 'admin' };

beforeEach(() => {
  linkError = null;
  createSetlist.mockReset();
  forgetPollSongs('e1');
});

describe('119: songs not saved are said, and kept', () => {
  it('everything saved: nothing left to say', async () => {
    createSetlist.mockResolvedValue({ data: { id: 'sl1' }, error: null });
    const res = await finalizePollIntoRehearsal(args);
    expect(res.error).toBeNull();
    expect(res.unsaved).toEqual({ songs: 0, link: false });
    expect(pollSongsWaiting('e1')).toBeNull();
  });

  it('the setlist refused: the rehearsal is made, 6 songs not saved, kept for Try again', async () => {
    createSetlist.mockResolvedValue({ data: null, error: new Error('new row violates row-level security policy') });
    const res = await finalizePollIntoRehearsal(args);
    expect(res.error).toBeNull();
    expect(res.data).toEqual({ id: 'e1' });
    expect(res.unsaved?.songs).toBe(6);
    expect(pollSongsWaiting('e1')).toMatchObject({ bandId: 'b1', songIds: ['s1', 's2', 's3', 's4', 's5', 's6'] });
  });

  it('the poll’s link to the rehearsal refused: said too', async () => {
    createSetlist.mockResolvedValue({ data: { id: 'sl1' }, error: null });
    linkError = { message: 'permission denied' };
    const res = await finalizePollIntoRehearsal(args);
    expect(res.error).toBeNull();
    expect(res.unsaved?.link).toBe(true);
  });

  it('somebody else signed in while it was locked in: kept for who did it, not for them', async () => {
    createSetlist.mockImplementation(async () => {
      setDeviceAccount('other');
      return { data: null, error: new Error('refused') };
    });
    await finalizePollIntoRehearsal(args);
    expect(pollSongsWaiting('e1')).toBeNull();
    setDeviceAccount('me');
    expect(pollSongsWaiting('e1')).toMatchObject({ bandId: 'b1' });
  });
});
