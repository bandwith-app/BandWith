import { describe, it, expect, vi, beforeEach } from 'vitest';

// No signal: every request fails like fetch does with the network gone.
const net = vi.hoisted(() => ({ offline: true, log: [] as Array<{ table: string; op: string; args: unknown[] }> }));
vi.mock('../../supabase', () => {
  const q = (table: string) => {
    const b: any = {};
    for (const op of ['insert', 'update', 'upsert', 'delete', 'select', 'eq', 'in', 'order', 'single', 'maybeSingle']) {
      b[op] = (...args: unknown[]) => {
        net.log.push({ table, op, args });
        return b;
      };
    }
    b.then = (res: (v: unknown) => void) =>
      res(net.offline ? { data: null, error: { message: 'TypeError: Failed to fetch' } } : { data: [{ id: 'x' }], error: null });
    return b;
  };
  return {
    isDemoMode: false,
    supabase: {
      from: (t: string) => q(t),
      rpc: async () => ({ data: null, error: null }),
      auth: {
        getSession: async () => ({ data: { session: { user: { id: 'u-1' } } } }),
        getUser: async () => ({ data: { user: { id: 'u-1' } } }),
      },
    },
    getSessionOfflineSafe: async () => ({ session: { user: { id: 'u-1' } }, offline: false }),
  };
});

import { savePersonalNote, deletePersonalNote } from '../personalLayer';
import { suggestSongChange } from '../songSuggestions';
import { readLiveOutbox } from '../../liveOutbox';
import { keepOrderOffline } from '../liveOutboxApi';

beforeEach(() => {
  localStorage.clear();
  net.offline = true;
  net.log = [];
});

describe('writes with no signal stay on the phone (plan §3.5)', () => {
  it('a new personal note is kept and marked new', async () => {
    const r = await savePersonalNote('s1', { type: 'song' }, '  capo 2  ');
    expect(r).toEqual({ error: null, queued: true });
    const [op] = readLiveOutbox('u-1');
    expect(op).toMatchObject({ kind: 'note', songId: 's1', body: 'capo 2', isNew: true });
    expect(typeof (op as { id: string }).id).toBe('string');
  });

  // Final audit M5: the first try may have landed, its answer lost.
  it('what waits has the id it was first sent with: one note, one suggestion', async () => {
    await savePersonalNote('s1', { type: 'song' }, 'capo 2');
    await suggestSongChange({ bandId: 'b1', songId: 's1', kind: 'note', note: 'Slower intro tonight' });
    const sent = net.log.filter((l) => l.op === 'insert').map((l) => (l.args[0] as { id?: string }).id);
    expect(sent).toHaveLength(2);
    expect(sent.every((x) => typeof x === 'string')).toBe(true);
    expect(readLiveOutbox('u-1').map((o) => (o as { id: string }).id)).toEqual(sent);
  });

  it('editing, then deleting, a note written offline leaves only its delete to send', async () => {
    await savePersonalNote('s1', { type: 'song' }, 'capo 2');
    const id = (readLiveOutbox('u-1')[0] as { id: string }).id;
    net.log = [];
    await savePersonalNote('s1', { type: 'song' }, 'capo 3', id);
    expect(net.log).toHaveLength(0); // not even tried: it isn't on the server
    expect(readLiveOutbox('u-1')).toHaveLength(1);
    await deletePersonalNote('s1', id);
    expect(readLiveOutbox('u-1')).toEqual([{ kind: 'noteDelete', id, songId: 's1' }]);
  });

  it('deleting a saved note waits on the phone', async () => {
    const r = await deletePersonalNote('s1', 'n-saved');
    expect(r).toEqual({ error: null, queued: true });
    expect(readLiveOutbox('u-1')).toEqual([{ kind: 'noteDelete', id: 'n-saved', songId: 's1' }]);
  });

  it('a note for the band waits on the phone', async () => {
    const r = await suggestSongChange({ bandId: 'b1', songId: 's1', kind: 'note', note: 'Slower intro tonight' });
    expect(r.error).toBeNull();
    expect(r.queued).toBe(true);
    const [op] = readLiveOutbox('u-1');
    expect(op).toMatchObject({ kind: 'suggestion', row: { band_id: 'b1', song_id: 's1', kind: 'note', proposed: { note: 'Slower intro tonight' } } });
  });

  it('online, nothing is queued', async () => {
    net.offline = false;
    expect(await savePersonalNote('s1', { type: 'song' }, 'capo 2')).toEqual({ error: null });
    expect(readLiveOutbox('u-1')).toEqual([]);
  });

  it("the leader's new order waits on the phone when the save has no signal; a refusal does not", async () => {
    const rows = [{ id: 'r2', setlist_id: 'sl', song_id: 'b', position: 0, set_number: 1 }, { id: 'r1', setlist_id: 'sl', song_id: 'a', position: 1, set_number: 1 }];
    const before = [{ songId: 'a', setNumber: 1 }, { songId: 'b', setNumber: 1 }];
    expect(await keepOrderOffline({ message: 'permission denied', code: '42501' }, { setlistId: 'sl', eventId: 'e1', rows, before })).toBe(false);
    expect(readLiveOutbox('u-1')).toEqual([]);
    expect(await keepOrderOffline({ message: 'Failed to fetch' }, { setlistId: 'sl', eventId: 'e1', rows, before })).toBe(true);
    expect(readLiveOutbox('u-1')).toEqual([{ kind: 'order', setlistId: 'sl', eventId: 'e1', rows, before }]);
  });

  // Online, the server busy for a moment: the same rule as the outbox
  // (isDefiniteRefusal), so the order stands and is sent when the server answers.
  it("full signal but the server busy (503, 429, a timeout): the leader's new order stands and waits on the phone too", async () => {
    net.offline = false;
    const rows = [{ id: 'r2', setlist_id: 'sl', song_id: 'b', position: 0, set_number: 1 }];
    const before = [{ songId: 'b', setNumber: 1 }];
    expect(await keepOrderOffline({ message: 'Service Unavailable' }, { setlistId: 'sl', rows, before })).toBe(true);
    expect(readLiveOutbox('u-1')).toHaveLength(1);
    localStorage.clear();
    expect(await keepOrderOffline({ message: 'canceling statement due to statement timeout', code: '57014' }, { setlistId: 'sl', rows, before })).toBe(true);
    localStorage.clear();
    // Refused for good: back to the saved order, nothing queued.
    expect(await keepOrderOffline({ message: 'Forbidden', code: '42501' }, { setlistId: 'sl', rows, before })).toBe(false);
    expect(await keepOrderOffline({ message: 'The setlist changed meanwhile.', code: 'BW_SETLIST_CONFLICT' }, { setlistId: 'sl', rows, before })).toBe(false);
    expect(readLiveOutbox('u-1')).toEqual([]);
    // Made by another account than the one signed in now: never queued.
    expect(await keepOrderOffline({ message: 'Service Unavailable' }, { setlistId: 'sl', rows, before }, 'u-2')).toBe(false);
    expect(readLiveOutbox('u-1')).toEqual([]);
  });
});
