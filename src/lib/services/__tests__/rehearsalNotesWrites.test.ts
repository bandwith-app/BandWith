import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Audit 06 #5: the outbox can only tell a 503 from a refusal if the write
 * says which HTTP status it got (supabase-js puts it next to the error).
 */
let answer: { data: unknown; error: unknown; status: number } = { data: null, error: null, status: 200 };
/** Answers in order, one per write (then `answer`). */
const answers: (typeof answer)[] = [];
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u1', newLocalId: () => 'x' }));
vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = {};
  for (const m of ['from', 'update', 'insert', 'delete', 'upsert', 'eq', 'in', 'select', 'maybeSingle']) chain[m] = vi.fn(() => chain);
  chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve(answers.shift() ?? answer).then(resolve);
  return { supabase: chain };
});

import { deleteNote, saveNote, setNoteOk, setPractised } from '../rehearsalNotes';
import { toNoteRow, type RehearsalNote } from '@/lib/rehearsalNotes';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { flushOutbox, queueNoteOp, readOutbox } from '@/lib/rehearsalNotesOutbox';
import { readRefusedLiveOps } from '@/lib/liveOutbox';
import { sendDeleteAgain } from '../liveOutboxApi';
import { supabase } from '@/lib/supabase';

const note: RehearsalNote = {
  id: 'n1',
  bandId: 'b',
  eventId: 'e',
  date: '2026-11-19',
  sessionId: null,
  songId: null,
  songTitle: null,
  preset: 'tempo',
  section: null,
  line: null,
  body: 'Bridge rushes',
  scope: 'band',
  status: 'open',
  markedAtS: null,
  createdBy: 'u1',
  okBy: null,
  okAt: null,
  createdAt: '2026-11-19T20:00:00.000Z',
  assignees: [],
};

describe('rehearsal note writes report their HTTP status', () => {
  beforeEach(() => {
    answer = { data: null, error: { message: 'Service Unavailable', code: '' }, status: 503 };
  });

  it('save, delete, practiced and OK: a 503 comes back as such', async () => {
    expect(await saveNote(note, [])).toMatchObject({ status: 503 });
    expect(await deleteNote('n1')).toMatchObject({ status: 503 });
    expect(await setPractised('n1', 'u1', true)).toMatchObject({ status: 503 });
    expect(await setNoteOk('n1', true)).toMatchObject({ status: 503 });
  });

  it('a saved note has no error', async () => {
    answer = { data: [{ id: 'n1' }], error: null, status: 200 };
    expect((await saveNote(note, [])).error).toBeNull();
  });
});

describe('#296 round 5 (Codex): an edit no longer allowed is a refusal, never a success', () => {
  it('update finds no row it may change (0 rows) and the insert finds the note there (23505): refused', async () => {
    answers.length = 0;
    answers.push(
      { data: [], error: null, status: 200 },
      { data: null, error: { code: '23505', message: 'duplicate key' }, status: 409 },
      // Asked again: still no row it may change.
      { data: [], error: null, status: 200 },
    );
    const r = await saveNote(note, []);
    expect(r.error).not.toBeNull();
    // Final (not retried): the outbox keeps its text in the refused list.
    const { isRetryableWriteError } = await import('@/lib/rehearsalNotesOutbox');
    expect(isRetryableWriteError(r.error, r.status)).toBe(false);
  });
});

describe('#296 round 8 (Codex r8 M1): two tabs replay the same new note', () => {
  it('the other tab inserted it between this update and insert (23505): the update now finds it, saved', async () => {
    answers.length = 0;
    answers.push(
      { data: [], error: null, status: 200 },
      { data: null, error: { code: '23505', message: 'duplicate key' }, status: 409 },
      { data: [{ id: 'n1' }], error: null, status: 200 },
    );
    const r = await saveNote(note, []);
    expect(r.error).toBeNull();
    expect(answers).toHaveLength(0);
  });
});

describe('B4: the server cannot reach its database', () => {
  it('PGRST000–003 are retried, also without a status; other PGRST codes stay final', async () => {
    const { isRetryableWriteError } = await import('@/lib/rehearsalNotesOutbox');
    for (const code of ['PGRST000', 'PGRST001', 'PGRST002', 'PGRST003']) {
      expect(isRetryableWriteError({ code, message: 'Could not connect with the database' })).toBe(true);
    }
    expect(isRetryableWriteError({ code: 'PGRST204', message: "Could not find the 'x' column" })).toBe(false);
  });
});

// Review of Dec 26: a note deleted with no signal went, with what an admin had written on it meanwhile.
describe('a note deleted here, sent later', () => {
  const api = { save: saveNote, remove: deleteNote, practised: setPractised, ok: setNoteOk };
  const row = (n: RehearsalNote) => ({ data: { ...toNoteRow(n), created_by: 'u1', created_at: n.createdAt, rehearsal_note_assignees: n.assignees.map((a) => ({ user_id: a.userId, practised_at: a.practisedAt })) }, error: null, status: 200 });
  const deleted = () => vi.mocked((supabase as unknown as { delete: () => void }).delete);
  beforeEach(() => {
    localStorage.clear();
    __resetDeviceAccount();
    setDeviceAccount('u1');
    answers.length = 0;
    answer = { data: [], error: null, status: 200 };
    deleted().mockClear();
    queueNoteOp('u1', { kind: 'delete', id: 'n1', was: [note] });
  });

  it('as it was: deleted', async () => {
    answers.push(row({ ...note, status: 'ok' }));
    await flushOutbox('u1', api);
    expect(deleted()).toHaveBeenCalledTimes(1);
    expect(readRefusedLiveOps('u1')).toEqual([]);
  });

  it.each([
    ['other words', { body: 'Bridge rushes, count it in eight' }],
    ['somebody it is for', { scope: 'members' as const, assignees: [{ userId: 'u2', practisedAt: null }] }],
  ])('%s since: it stays, and is asked about; "Delete anyway" deletes it', async (_, change) => {
    answers.push(row({ ...note, ...change }));
    await flushOutbox('u1', api);
    expect(deleted()).not.toHaveBeenCalled();
    expect(readOutbox('u1')).toEqual([]);
    const [asked] = readRefusedLiveOps('u1');
    expect(asked).toMatchObject({ kind: 'delete', what: 'rehearsalNote', ids: ['n1'], reason: 'changed' });
    await sendDeleteAgain('u1', asked);
    expect(deleted()).toHaveBeenCalledTimes(1);
  });

  it('can’t be read: it waits', async () => {
    answers.push({ data: null, error: { message: 'Failed to fetch', code: '' }, status: 0 });
    await flushOutbox('u1', api);
    expect(deleted()).not.toHaveBeenCalled();
    expect(readOutbox('u1')).toHaveLength(1);
  });
});
