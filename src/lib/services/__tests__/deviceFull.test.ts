/**
 * Final audit M7: no signal and the device full. A change that could be
 * neither sent nor kept is said as not saved, never as "saved on this phone".
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const off = { message: 'TypeError: Failed to fetch', code: '' };
vi.mock('@/lib/supabase', () => {
  const q: any = new Proxy({}, { get: (_t, p) => (p === 'then' ? (r: any) => Promise.resolve({ data: null, error: off }).then(r) : () => q) });
  return { isDemoMode: false, supabase: { from: () => q, auth: {} } };
});
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u1', newLocalId: () => 'n1' }));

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
