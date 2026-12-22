/**
 * Final audit M6: rehearsal notes changed again after a send whose answer was
 * lost, or while someone else worked on the same note. The real outbox and the
 * real writes, over a small database with 132's rules.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ notes: [] as Row[], people: [] as Row[], offline: false, lose: '' as string, writes: [] as Array<{ table: string; op: string; value: any }> }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const st = { op: 'select', value: undefined as any, tests: [] as Array<(r: Row) => boolean>, ignore: false };
    const list = () => (table === 'rehearsal_notes' ? db.notes : db.people);
    const run = () => {
      if (db.offline) return { data: null, error: { message: 'Failed to fetch' }, status: 0 };
      let data: Row[] = list().filter((r) => st.tests.every((f) => f(r)));
      let error: unknown = null;
      if (st.op === 'select' && table === 'rehearsal_notes') data = data.map((r) => ({ ...r, rehearsal_note_assignees: db.people.filter((p) => p.note_id === r.id) }));
      if (st.op !== 'select') db.writes.push({ table, op: st.op, value: st.value });
      if (st.op === 'update') data.forEach((r) => Object.assign(r, st.value));
      if (st.op === 'delete') {
        const gone = new Set(data);
        if (table === 'rehearsal_notes') db.notes = db.notes.filter((r) => !gone.has(r));
        else db.people = db.people.filter((r) => !gone.has(r));
      }
      if (st.op === 'insert') {
        if (db.notes.some((r) => r.id === st.value.id)) error = { code: '23505', message: 'duplicate key' };
        else if (st.value.status === 'ok') error = { code: '22023', message: 'A new note is not OK yet' };
        else db.notes.push({ ...st.value });
      }
      if (st.op === 'upsert') for (const v of st.value) if (!db.people.some((r) => r.note_id === v.note_id && r.user_id === v.user_id)) db.people.push({ practised_at: null, ...v });
      if (db.lose === `${table}.${st.op}` && !error) {
        db.lose = '';
        db.offline = true;
        return { data: null, error: { message: 'Failed to fetch' }, status: 0 };
      }
      return { data: error ? null : data, error, status: error ? 409 : 200 };
    };
    const q: any = {
      update: (v: any) => ((st.op = 'update'), (st.value = v), q),
      insert: (v: any) => ((st.op = 'insert'), (st.value = v), q),
      upsert: (v: any) => ((st.op = 'upsert'), (st.value = v), q),
      delete: () => ((st.op = 'delete'), q),
      select: () => q,
      eq: (k: string, v: unknown) => (st.tests.push((r) => r[k] === v), q),
      in: (k: string, v: unknown[]) => (st.tests.push((r) => v.includes(r[k])), q),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
    };
    return q;
  };
  return { supabase: { from } };
});

vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'gia', newLocalId: () => 'x' }));

import { deleteNote, saveNote, setNoteOk, setPractised } from '../rehearsalNotes';
import { sendWaitingNow } from '@/app/hooks/useLiveOutbox';
import { clearNoteBackoff, flushOutbox, queueNoteOp, readOutbox, readRejected, sendUnkept, writeOutbox, type NoteOp } from '@/lib/rehearsalNotesOutbox';
import type { RehearsalNote } from '@/lib/rehearsalNotes';

const ME = 'gia';
const api = { save: saveNote, remove: deleteNote, practised: setPractised, ok: setNoteOk };
const note = (over: Partial<RehearsalNote> = {}): RehearsalNote => ({
  id: 'n1', bandId: 'b', eventId: 'e', date: '2027-01-14', sessionId: null, songId: 's1', songTitle: 'Harlem Nocturne', preset: 'tempo',
  section: null, line: null, body: 'Slower', scope: 'band', status: 'open', markedAtS: null, createdBy: ME, okBy: null, okAt: null,
  createdAt: '2027-01-14T20:00:00.000Z', assignees: [], ...over,
});
const forPeople = (...ids: string[]): Partial<RehearsalNote> => ({ scope: 'members', assignees: ids.map((userId) => ({ userId, practisedAt: null })) });
const send = async () => {
  db.offline = false;
  return flushOutbox(ME, api);
};
const save = (n: RehearsalNote, was?: RehearsalNote) =>
  queueNoteOp(ME, { kind: 'save', note: n, before: was?.assignees.map((a) => a.userId) ?? [], ...(was ? { was } : { isNew: true as const }) });
const people = () => db.people.map((r) => r.user_id).sort();
/** The note as the server has it, put there by someone. */
const onServer = (n: RehearsalNote) => {
  db.notes = [{ id: n.id, band_id: 'b', event_id: 'e', occurrence_date: n.date, session_id: null, song_id: n.songId, song_title: n.songTitle, preset: n.preset, section: n.section, line: n.line, body: n.body, scope: n.scope, status: n.status, marked_at_s: null }];
  db.people = n.assignees.map((a) => ({ note_id: n.id, user_id: a.userId, practised_at: null }));
};

beforeEach(() => {
  localStorage.clear();
  clearNoteBackoff();
  Object.assign(db, { notes: [], people: [], offline: false, lose: '', writes: [] });
});

describe('who a note is for, after a lost answer (M6 a)', () => {
  it('a person taken off after the first send landed is off the note', async () => {
    save(note(forPeople('leo', 'mia')));
    db.lose = 'rehearsal_note_assignees.upsert';
    await send();
    expect(people()).toEqual(['leo', 'mia']);
    save(note(forPeople('mia')));
    await send();
    expect(people()).toEqual(['mia']);
    expect(readOutbox(ME)).toEqual([]);
  });

  it('the first send never landed: who stays on it is added all the same', async () => {
    db.offline = true;
    save(note(forPeople('leo', 'mia')));
    await flushOutbox(ME, api);
    save(note(forPeople('mia')));
    await send();
    expect(people()).toEqual(['mia']);
  });

  it('taken off, the answer lost, then put back: on the note', async () => {
    const was = note(forPeople('leo', 'mia'));
    onServer(was);
    save(note(forPeople('mia')), was);
    db.lose = 'rehearsal_note_assignees.delete';
    await send();
    expect(people()).toEqual(['mia']);
    save(note(forPeople('leo', 'mia')), was);
    await send();
    expect(people()).toEqual(['leo', 'mia']);
  });

  it('someone an admin added or took off meanwhile stays so', async () => {
    const was = note(forPeople('leo', 'mia'));
    onServer(was);
    db.people = [{ note_id: 'n1', user_id: 'mia' }, { note_id: 'n1', user_id: 'sam' }];
    save(note({ ...forPeople('leo', 'mia'), body: 'Slower, please' }), was);
    await send();
    expect(people()).toEqual(['mia', 'sam']);
    expect(db.notes[0].body).toBe('Slower, please');
  });
});

describe('a mark waiting on a new note (M6 b)', () => {
  it('Practiced, then its words changed: the note goes first, and the mark stays', async () => {
    db.offline = true;
    save(note(forPeople(ME)));
    queueNoteOp(ME, { kind: 'practised', id: 'n1', userId: ME, value: true });
    save(note({ ...forPeople(ME), body: 'Slower intro' }));
    expect(readOutbox(ME).map((o) => o.kind)).toEqual(['save', 'practised']);
    await send();
    expect(db.notes[0].body).toBe('Slower intro');
    expect(db.people[0].practised_at).not.toBeNull();
  });

  it('OK, then its words changed: written and OK, nothing refused', async () => {
    db.offline = true;
    save(note());
    queueNoteOp(ME, { kind: 'ok', id: 'n1', value: true });
    // As the list shows it: OK already.
    save(note({ status: 'ok', body: 'Slower intro' }));
    await send();
    expect(db.notes[0]).toMatchObject({ body: 'Slower intro', status: 'ok' });
    expect(readRejected(ME)).toEqual([]);
  });
});

describe('only what the edit changed is sent (M6 c)', () => {
  it('words edited while an admin marks it OK and picks another preset: both stay', async () => {
    const was = note();
    onServer(note({ status: 'ok', preset: 'ending' }));
    save(note({ body: 'Slower intro' }), was);
    await send();
    expect(db.notes[0]).toMatchObject({ body: 'Slower intro', status: 'ok', preset: 'ending' });
  });

  it('a new note sent again after a lost answer: marked OK meanwhile, it stays OK', async () => {
    save(note());
    db.lose = 'rehearsal_notes.insert';
    await send();
    db.notes[0].status = 'ok';
    save(note({ body: 'Slower intro' }));
    await send();
    expect(db.notes[0]).toMatchObject({ body: 'Slower intro', status: 'ok' });
  });

  it('changed, the answer lost, then changed back: back as it was', async () => {
    const was = note();
    onServer(was);
    save(note({ body: 'Faster' }), was);
    db.lose = 'rehearsal_notes.update';
    await send();
    expect(db.notes[0].body).toBe('Faster');
    save(note(), was);
    await send();
    expect(db.notes[0].body).toBe('Slower');
  });

  it('a mark still becomes a note once written', async () => {
    const mark = note({ status: 'marked', preset: null, body: null });
    onServer(mark);
    save(note({ preset: null, body: 'Bridge rushes' }), mark);
    await send();
    expect(db.notes[0]).toMatchObject({ status: 'open', body: 'Bridge rushes' });
  });

  it('only its people changed: they go with who it is for, nothing else of it is written', async () => {
    const was = note();
    onServer(was);
    save(note(forPeople('mia')), { ...was, scope: 'members' });
    await send();
    expect(db.writes.filter((w) => w.table === 'rehearsal_notes').map((w) => w.value)).toEqual([{ scope: 'members' }]);
    expect(people()).toEqual(['mia']);
  });
});

// The app's main sender (start, back online, every 30 s, Send now): its own api
// around the same writes. Opus review of the M6 fixes.
describe("through the app's own sender", () => {
  const sendAll = async () => {
    db.offline = false;
    return sendWaitingNow(ME);
  };

  it('a person taken off after a lost answer is off the note', async () => {
    save(note(forPeople('leo', 'mia')));
    db.lose = 'rehearsal_note_assignees.upsert';
    await sendAll();
    expect(people()).toEqual(['leo', 'mia']);
    save(note(forPeople('mia')));
    clearNoteBackoff();
    await sendAll();
    expect(people()).toEqual(['mia']);
    expect(readOutbox(ME)).toEqual([]);
  });

  it("only the words I changed: the admin's preset and OK stay", async () => {
    const was = note();
    onServer(was);
    save(note({ body: 'Slower, please' }), was);
    Object.assign(db.notes[0], { preset: 'nailed', status: 'ok' });
    await sendAll();
    expect(db.notes[0]).toMatchObject({ body: 'Slower, please', preset: 'nailed', status: 'ok' });
  });
});

describe('a new note sent again after a lost answer', () => {
  it('not changed here: what the band did with it since stays', async () => {
    save(note(forPeople('leo', 'mia')));
    db.lose = 'rehearsal_note_assignees.upsert';
    await send();
    Object.assign(db.notes[0], { body: 'Slower, count us in', preset: 'groove', status: 'ok' });
    db.people = db.people.filter((r) => r.user_id !== 'leo');
    clearNoteBackoff();
    await send();
    expect(db.notes[0]).toMatchObject({ body: 'Slower, count us in', preset: 'groove', status: 'ok' });
    expect(people()).toEqual(['mia']);
    expect(readOutbox(ME)).toEqual([]);
    expect(readRejected(ME)).toEqual([]);
  });

  it('changed here since: only that is written', async () => {
    save(note());
    db.lose = 'rehearsal_notes.insert';
    await send();
    Object.assign(db.notes[0], { preset: 'groove' });
    save(note({ body: 'Much slower' }));
    clearNoteBackoff();
    await send();
    expect(db.notes[0]).toMatchObject({ body: 'Much slower', preset: 'groove' });
  });

  it('only the note had landed: its people are added', async () => {
    save(note(forPeople('leo', 'mia')));
    db.lose = 'rehearsal_notes.insert';
    await send();
    expect(people()).toEqual([]);
    clearNoteBackoff();
    await send();
    expect(people()).toEqual(['leo', 'mia']);
  });

  it('a mark, then its words: a note', async () => {
    save(note({ status: 'marked', preset: null, body: null }));
    db.lose = 'rehearsal_notes.insert';
    await send();
    save(note());
    clearNoteBackoff();
    await send();
    expect(db.notes).toHaveLength(1);
    expect(db.notes[0]).toMatchObject({ body: 'Slower', status: 'open' });
  });
});

it('a note a bandmate deleted meanwhile is not made again: my words are kept apart', async () => {
  const was = note();
  db.offline = true;
  save(note({ body: 'Slower, please' }), was);
  await send();
  expect(db.notes).toEqual([]);
  expect(readRejected(ME).map((n) => n.body)).toEqual(['Slower, please']);
});

describe('queued by an older build', () => {
  it('a mark put ahead of its new note goes after it', async () => {
    writeOutbox(ME, [{ kind: 'practised', id: 'n1', userId: ME, value: true }, { kind: 'save', note: note(forPeople(ME)), before: [] }]);
    await send();
    expect(db.people[0].practised_at).not.toBeNull();
    expect(readOutbox(ME)).toEqual([]);
  });

  it('changed again here after a lost answer: a person taken off is off', async () => {
    writeOutbox(ME, [{ kind: 'save', note: note(forPeople('leo', 'mia')), before: [] }]);
    db.lose = 'rehearsal_note_assignees.upsert';
    await send();
    queueNoteOp(ME, { kind: 'save', note: note({ ...forPeople('mia'), body: 'New words' }), before: [], was: note(forPeople('leo', 'mia')) });
    clearNoteBackoff();
    await send();
    expect(people()).toEqual(['mia']);
    expect(db.notes[0].body).toBe('New words');
  });
});

describe('device full, sent at once', () => {
  const op = (n: RehearsalNote): NoteOp => ({ kind: 'save', note: n, before: [], isNew: true });
  it('tried again with other words after a lost answer: one note, the last words', async () => {
    db.lose = 'rehearsal_notes.insert';
    expect(await sendUnkept(ME, op(note(forPeople('leo', 'mia'))), api)).toBe(false);
    db.offline = false;
    expect(await sendUnkept(ME, op(note({ ...forPeople('mia'), body: 'Last words' })), api)).toBe(true);
    expect(db.notes).toHaveLength(1);
    expect(db.notes[0].body).toBe('Last words');
    expect(people()).toEqual(['mia']);
  });

  it('a send of everything that starts meanwhile never puts the older words back', async () => {
    onServer(note());
    writeOutbox(ME, [{ kind: 'save', note: note({ body: 'Old words' }), before: [], was: note() }]);
    const now = sendUnkept(ME, { kind: 'save', note: note({ body: 'Last words' }), before: [], was: note() }, api);
    await Promise.all([now, flushOutbox(ME, api)]);
    expect(await now).toBe(true);
    await flushOutbox(ME, api);
    expect(db.notes[0].body).toBe('Last words');
    expect(db.writes.map((w) => w.value.body)).not.toContain('Old words');
  });

  it('deleted while older words wait: stays deleted', async () => {
    onServer(note());
    writeOutbox(ME, [{ kind: 'save', note: note({ body: 'Old words' }), before: [], was: note() }]);
    await Promise.all([sendUnkept(ME, { kind: 'delete', id: 'n1' }, api), flushOutbox(ME, api)]);
    await flushOutbox(ME, api);
    expect(db.notes).toEqual([]);
    expect(readOutbox(ME)).toEqual([]);
  });

  const edit = (n: RehearsalNote, was: RehearsalNote): NoteOp => ({ kind: 'save', note: n, before: was.assignees.map((a) => a.userId), was });
  // Second Opus review.
  it('an older save waits, a newer one lands with its answer lost, then is undone: undone on the server too', async () => {
    const was = note(forPeople('leo'));
    onServer(was);
    writeOutbox(ME, [edit(note({ ...forPeople('leo'), body: 'Slower, please' }), was)]);
    db.lose = 'rehearsal_note_assignees.upsert';
    expect(await sendUnkept(ME, edit(note({ ...forPeople('leo', 'mia'), body: 'Slower, please', preset: 'groove' as never }), was), api)).toBe(false);
    expect(people()).toEqual(['leo', 'mia']);
    db.offline = false;
    expect(await sendUnkept(ME, edit(note({ ...forPeople('leo'), body: 'Slower, please' }), was), api)).toBe(true);
    expect(people()).toEqual(['leo']);
    expect(db.notes[0]).toMatchObject({ body: 'Slower, please', preset: 'tempo' });
  });

  it('it lands, the mark behind it does not: saved, the older words are gone and the mark still waits', async () => {
    const was = note(forPeople(ME));
    onServer(was);
    const mark: NoteOp = { kind: 'practised', id: 'n1', userId: ME, value: true };
    writeOutbox(ME, [edit(note({ ...forPeople(ME), body: 'Old words' }), was), mark]);
    const cut = { ...api, practised: async () => ({ error: { message: 'Failed to fetch' } }) };
    expect(await sendUnkept(ME, edit(note({ ...forPeople(ME), body: 'Last words' }), was), cut)).toBe(true);
    expect(db.notes[0].body).toBe('Last words');
    expect(readOutbox(ME)).toEqual([mark]);
  });

  it('the other notes go right after it, in the same Send now', async () => {
    onServer(note());
    save(note({ id: 'n2', body: 'Softer ending' }));
    const [, res] = await Promise.all([sendUnkept(ME, edit(note({ body: 'Last words' }), note()), api), flushOutbox(ME, api)]);
    expect(res).toMatchObject({ sent: 1, left: 0 });
    expect(db.notes.map((n) => n.body)).toEqual(['Last words', 'Softer ending']);
  });

  it('a mark an older build put ahead of its note goes after it', async () => {
    writeOutbox(ME, [{ kind: 'practised', id: 'n1', userId: ME, value: true }, { kind: 'save', note: note(forPeople(ME)), before: [] }]);
    expect(await sendUnkept(ME, { kind: 'save', note: note({ ...forPeople(ME), body: 'Last words' }), before: [] }, api)).toBe(true);
    expect(db.people[0].practised_at).not.toBeNull();
    expect(readOutbox(ME)).toEqual([]);
  });
});

it('a mark, then its words, sent with the answer lost; the band rewrites them: theirs stay, mine are kept apart', async () => {
  save(note({ status: 'marked', preset: null, body: null }));
  save(note());
  db.lose = 'rehearsal_notes.insert';
  await send();
  expect(db.notes[0].body).toBe('Slower');
  db.notes[0].body = 'Slower, count us in';
  clearNoteBackoff();
  await send();
  expect(db.notes[0].body).toBe('Slower, count us in');
  expect(readRejected(ME).map((n) => n.body)).toEqual(['Slower']);
  expect(readOutbox(ME)).toEqual([]);
});

it('one more person on a note an admin made for the whole band meanwhile: for those people, as I chose', async () => {
  const was = note(forPeople('leo'));
  onServer(was);
  save(note(forPeople('leo', 'mia')), was);
  // For the whole band: nobody is named on it any more.
  Object.assign(db.notes[0], { scope: 'band' });
  db.people = [];
  // Its people land and the answer is lost: the second time is the same.
  db.lose = 'rehearsal_note_assignees.upsert';
  await send();
  clearNoteBackoff();
  await send();
  expect(db.notes[0].scope).toBe('members');
  expect(people()).toEqual(['leo', 'mia']);
});

// Third Opus review: what I had in front of me is mine to change, whoever wrote it.
describe("the band's version opened and changed here: saved, never refused", () => {
  const theirs = { body: 'Slower, count us in' };
  it('after a direct send whose answer was lost', async () => {
    const mine = note({ id: 'n7' });
    db.lose = 'rehearsal_notes.insert';
    expect(await sendUnkept(ME, { kind: 'save', note: mine, before: [], isNew: true }, api)).toBe(false);
    db.offline = false;
    Object.assign(db.notes[0], theirs);
    const seen = { ...mine, ...theirs };
    expect(await sendUnkept(ME, { kind: 'save', note: { ...seen, body: 'Count us in, softly' }, before: [], was: seen }, api)).toBe(true);
    expect(db.notes[0].body).toBe('Count us in, softly');
  });

  it('after a new note that waited was tried on its own, then sent with the rest', async () => {
    const mine = note({ id: 'n8' });
    save(mine);
    db.offline = true;
    expect(await sendUnkept(ME, { kind: 'practised', id: 'n8', userId: ME, value: true }, api)).toBe(false);
    await send();
    Object.assign(db.notes[0], theirs, { preset: 'groove' });
    save({ ...mine, body: 'Count us in, softly' }, { ...mine, ...theirs });
    // Settled when it was sent: the new edit is only an edit.
    expect(readOutbox(ME)[0]).not.toHaveProperty('isNew');
    await send();
    expect(db.notes[0]).toMatchObject({ body: 'Count us in, softly', preset: 'groove' });
    expect(readRejected(ME)).toEqual([]);
  });
});

// Train 5 review: no room on the device, a first try that did not go, then an edit of the band's version.
const ed = (n: RehearsalNote, was: RehearsalNote): NoteOp => ({ kind: 'save', note: n, before: was.assignees.map((a) => a.userId), was });
/** My edit, no room, not sent; the band changes the note; I open what is there now and change it. */
const failedFirst = async (was: RehearsalNote) => {
  onServer(was);
  db.offline = true;
  expect(await sendUnkept(ME, ed({ ...was, body: 'Mine' }, was), api)).toBe(false);
  db.offline = false;
};
it('what the band changed, put back by me', async () => {
  const was = note();
  await failedFirst(was);
  db.notes[0].preset = 'groove';
  const seen = note({ preset: 'groove' as never });
  expect(await sendUnkept(ME, ed({ ...seen, preset: 'tempo', body: 'Mine' }, seen), api)).toBe(true);
  expect(db.notes[0]).toMatchObject({ body: 'Mine', preset: 'tempo' });
});
it('someone an admin added, taken off by me', async () => {
  const was = note(forPeople('leo'));
  await failedFirst(was);
  db.people.push({ note_id: 'n1', user_id: 'sam', practised_at: null });
  const seen = note(forPeople('leo', 'sam'));
  expect(await sendUnkept(ME, ed({ ...note(forPeople('leo')), body: 'Mine' }, seen), api)).toBe(true);
  expect(people()).toEqual(['leo']);
});
it('someone an admin took off, put back by me', async () => {
  const was = note(forPeople('leo', 'mia'));
  await failedFirst(was);
  db.people = db.people.filter((p) => p.user_id !== 'mia');
  const seen = note(forPeople('leo'));
  expect(await sendUnkept(ME, ed({ ...note(forPeople('leo', 'mia')), body: 'Mine' }, seen), api)).toBe(true);
  expect(people()).toEqual(['leo', 'mia']);
});
it('the same without a failed first try', async () => {
  const seen = note({ preset: 'groove' as never });
  onServer(seen);
  expect(await sendUnkept(ME, ed({ ...seen, preset: 'tempo', body: 'Mine' }, seen), api)).toBe(true);
  expect(db.notes[0]).toMatchObject({ body: 'Mine', preset: 'tempo' });
});
