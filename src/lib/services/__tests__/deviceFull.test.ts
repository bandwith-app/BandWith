/**
 * Final audit M7: no signal and the device full. A change that could be
 * neither sent nor kept is said as not saved, never as "saved on this phone".
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const off = { message: 'TypeError: Failed to fetch', code: '' };
/** The server: every request fails, or (`has`) it is back and already has this id. */
const net = vi.hoisted(() => ({ has: null as string | null, sent: [] as Array<{ op: string; value: any }> }));
vi.mock('@/lib/supabase', () => {
  const from = () => {
    let op = '';
    let value: any;
    const answer = () => {
      net.sent.push({ op, value });
      if (!net.has) return { data: null, error: off };
      if (op === 'insert' && value.id === net.has) return { data: null, error: { code: '23505', message: 'duplicate key' } };
      return { data: [{ id: net.has }], error: null };
    };
    const q: any = new Proxy({}, {
      get: (_t, p) => {
        if (p === 'then') return (r: any) => Promise.resolve(answer()).then(r);
        return (v: any) => {
          if (p === 'insert' || p === 'update' || p === 'delete') [op, value] = [p, v];
          return q;
        };
      },
    });
    return q;
  };
  return { isDemoMode: false, supabase: { from, auth: {} } };
});
const ids = vi.hoisted(() => ({ n: 0 }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u1', newLocalId: () => `n${++ids.n}` }));

import { deletePersonalNote, savePersonalNote } from '../personalLayer';
import { suggestSongChange } from '../songSuggestions';
import { keepOrderOffline } from '../liveOutboxApi';
import { readLiveOutbox } from '@/lib/liveOutbox';
import { queueNoteOp, readOutbox, sendUnkept, writeOutbox, type NoteOp, type OutboxApi } from '@/lib/rehearsalNotesOutbox';
import type { UserError } from '@/lib/userError';

let full = true;
beforeEach(() => {
  localStorage.clear();
  full = true;
  net.has = null;
  net.sent = [];
  const real = localStorage;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => real.getItem(k),
    removeItem: (k: string) => real.removeItem(k),
    key: (i: number) => real.key(i),
    get length() { return real.length; },
    clear: () => real.clear(),
    setItem: (k: string, v: string) => {
      if (full) throw new DOMException('full', 'QuotaExceededError');
      real.setItem(k, v);
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('no signal, device full', () => {
  it('my note: not said to be kept, and why', async () => {
    const r = await savePersonalNote('s1', { type: 'song' }, 'Watch the drummer');
    expect(r.queued).toBeUndefined();
    expect((r.error as UserError).userFacing).toBe(true);
    expect((r.error as UserError).message).toMatch(/Not saved.*Keep this open/);
    expect(readLiveOutbox('u1')).toEqual([]);
  });

  it('deleting my note: not said to be done', async () => {
    const r = await deletePersonalNote('s1', 'n9');
    expect(r.queued).toBeUndefined();
    expect((r.error as UserError).message).toMatch(/Not saved/);
  });

  it('a suggestion to the band: not said to be kept', async () => {
    const r = await suggestSongChange({ kind: 'note', bandId: 'b1', songId: 's1', note: 'Key of D' });
    expect(r.queued).toBeUndefined();
    expect((r.error as unknown as UserError).message).toMatch(/Not saved/);
  });

  it("the leader's new order: not kept, so Stage goes back to the saved one", async () => {
    const rows = [{ id: 'r1', setlist_id: 'sl', song_id: 'a', position: 0, set_number: 1 }];
    expect(await keepOrderOffline(off, { setlistId: 'sl', rows, before: [{ songId: 'a' }] })).toBe(false);
    full = false;
    expect(await keepOrderOffline(off, { setlistId: 'sl', rows, before: [{ songId: 'a' }] })).toBe(true);
  });
});

// The first try may have landed, its answer lost.
describe('saved again from the same sheet once the signal is back: never a second copy', () => {
  it('my note: the one there takes the words as they are now', async () => {
    await savePersonalNote('s1', { type: 'song' }, 'Capo 2', undefined, undefined, 'mine');
    net.has = 'mine';
    expect(await savePersonalNote('s1', { type: 'song' }, 'Capo 3', undefined, undefined, 'mine')).toEqual({ error: null });
    expect(net.sent.map((x) => x.op)).toEqual(['insert', 'insert', 'update']);
    expect(net.sent[2].value.body).toBe('Capo 3');
  });

  it('a suggestion: already with the admins, so it is sent', async () => {
    const send = () => suggestSongChange({ kind: 'note', bandId: 'b1', songId: 's1', note: 'Key of D' });
    await send();
    const first = net.sent[0].value.id;
    net.has = first;
    expect((await send()).error).toBeNull();
    expect(net.sent.map((x) => x.value.id)).toEqual([first, first]);
    // The same words another day: a new one.
    await send();
    expect(net.sent[2].value.id).not.toBe(first);
  });
});

describe('a rehearsal note the device could not keep', () => {
  const save = (body: string): NoteOp => ({ kind: 'save', note: { id: 'x', body, scope: 'band', assignees: [] } as never, before: [] });
  const apiOf = (error: unknown = null) => {
    const sent: string[] = [];
    const answer = (what: string) => async (n?: any) => (sent.push(`${what}:${n?.body ?? n}`), { error });
    return { sent, api: { save: answer('save'), remove: answer('delete'), practised: answer('practised'), ok: answer('ok'), hide: answer('hide') } as unknown as OutboxApi };
  };

  it('the caller is told', () => {
    expect(queueNoteOp('u1', save('Slower'))).toBe(false);
    expect(readOutbox('u1')).toEqual([]);
    full = false;
    expect(queueNoteOp('u1', save('Slower'))).toBe(true);
  });

  it('with signal it is sent at once, with what waited for the same note and nothing of it left behind', async () => {
    full = false;
    writeOutbox('u1', [save('Slower'), { kind: 'practised', id: 'x', userId: 'u1', value: true }, { kind: 'delete', id: 'other' }]);
    const { api, sent } = apiOf();
    expect(await sendUnkept('u1', save('Slower intro'), api)).toBe(true);
    expect(sent).toEqual(['save:Slower intro', 'practised:x']);
    expect(readOutbox('u1')).toEqual([{ kind: 'delete', id: 'other' }]);
  });

  it('with no signal either: false, and what waited still waits', async () => {
    full = false;
    writeOutbox('u1', [save('Slower')]);
    full = true;
    expect(await sendUnkept('u1', save('Slower intro'), apiOf(off).api)).toBe(false);
    expect(readOutbox('u1')).toEqual([save('Slower')]);
  });
});
