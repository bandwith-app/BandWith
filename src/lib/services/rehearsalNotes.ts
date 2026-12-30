/**
 * Rehearsal notes (migration 132). Reads are by rehearsal occurrence (Live
 * mode, the rehearsal page) or by band (To practice, A3); writes are
 * idempotent upserts by the note's own id, so the offline outbox can replay.
 */
import { supabase } from '@/lib/supabase';
import { isKeepable } from '@/lib/offline/keptActions';
import { assignedTo, changedNoteFields, EDITABLE_NOTE_FIELDS, fromNoteRow, isAsk, noteField, toNoteRow, type NoteField, type RehearsalNote } from '@/lib/rehearsalNotes';
import { noteIdeasSent, type NoteEdit } from '@/lib/rehearsalNotesOutbox';
import { deviceAccount } from '@/lib/deviceAccount';
import { t } from '@/lib/i18n';
import { keepRefused } from '@/lib/liveOutbox';
import { notifySuggestionsChanged } from './songSuggestions';

/** Must match the SELECT grants in 132 + 167 + 371 (rehearsalNotesMigration.test.ts). */
export const NOTE_COLUMNS =
  'id, band_id, event_id, occurrence_date, session_id, song_id, song_title, preset, section, line, body, scope, status, marked_at_s, created_by, ok_by, ok_at, created_at, updated_at, only_me, idea_by';
export const ASSIGNEE_COLUMNS = 'note_id, user_id, practised_at';

const SELECT = `${NOTE_COLUMNS}, rehearsal_note_assignees(${ASSIGNEE_COLUMNS})`;

const parse = (rows: unknown): RehearsalNote[] =>
  Array.isArray(rows) ? rows.map(fromNoteRow).filter((n): n is RehearsalNote => !!n) : [];

/** Notes of one rehearsal occurrence (`date` null: every note of the event); `null` when they couldn't be read (offline). */
export async function fetchOccurrenceNotes(eventId: string, date: string | null): Promise<RehearsalNote[] | null> {
  let q = supabase
    .from('rehearsal_notes')
    .select(SELECT)
    .eq('event_id', eventId);
  if (date) q = q.eq('occurrence_date', date);
  const { data, error } = await q.order('created_at', { ascending: true });
  return error ? null : parse(data);
}

const MOST = 300;

/** A band's notes that are not OK yet (To practice, From last time). */
export async function fetchOpenBandNotes(bandId: string): Promise<RehearsalNote[] | null> {
  const open = () => supabase.from('rehearsal_notes').select(SELECT).eq('band_id', bandId).neq('status', 'ok');
  const { data, error } = await open().order('created_at', { ascending: false }).limit(MOST);
  if (error) return null;
  if ((data?.length ?? 0) < MOST) return parse(data);
  // Asks to practice (370) are never closed: many of them must not push a rehearsal's open notes out.
  const own = await open().not('event_id', 'is', null).order('created_at', { ascending: false }).limit(MOST);
  if (own.error) return null;
  return [...new Map([...parse(data), ...parse(own.data)].map((n) => [n.id, n])).values()];
}

/** A write's error and its HTTP status (the outbox keeps a note on a 503, audit 06 #5). */
type WriteResult = { error: unknown; status?: number; /** An ask (370) that went to fewer people: somebody is no longer in the band. */ people?: string[] };
const result = (r: { error: unknown; status?: number }): WriteResult => ({ error: r.error, status: r.status });

const notEditable = (message: string): WriteResult => ({ error: { code: '42501', message }, status: 403 });

/** Its people, once the note is there. `people`: added or taken off by an earlier version, on the server or not: set as they are now. */
async function saveAssignees(note: RehearsalNote, before: string[], people: string[] = []): Promise<WriteResult> {
  const want = assignedTo(note);
  const gone = [...new Set([...before, ...people])].filter((u) => !want.includes(u));
  const added = want.filter((u) => !before.includes(u) || people.includes(u));
  if (gone.length) {
    const del = await supabase.from('rehearsal_note_assignees').delete().eq('note_id', note.id).in('user_id', gone);
    if (del.error) return result(del);
  }
  if (added.length) {
    const add = await supabase
      .from('rehearsal_note_assignees')
      .upsert(added.map((user_id) => ({ note_id: note.id, user_id })), { onConflict: 'note_id,user_id', ignoreDuplicates: true });
    if (add.error) return result(add);
  }
  return { error: null };
}

/** A new note is never OK yet: its OK, if any, waits behind it (132 refuses a new OK note). */
const insertNote = (note: RehearsalNote) => {
  const row = toNoteRow(note);
  return supabase.from('rehearsal_notes').insert({ ...row, status: row.status === 'ok' ? 'open' : row.status });
};
const alreadyThere = (error: unknown) => (error as { code?: string } | null)?.code === '23505';

/** Written, a mark becomes a note. Only a mark: one an admin marked OK meanwhile stays OK. */
const openMark = async (id: string): Promise<WriteResult> =>
  result(await supabase.from('rehearsal_notes').update({ status: 'open' }).eq('id', id).eq('status', 'marked'));

/**
 * Save a note and its assignees. `before` = the assignees saved until now
 * (removed ones are deleted, new ones added). `edit`: what it was made on;
 * only what it changed is sent, so what someone else did meanwhile stays
 * (final audit M6). Same call twice = no change.
 */
export async function saveNote(note: RehearsalNote, before: string[], edit: NoteEdit = {}): Promise<WriteResult> {
  if (edit.isNew) {
    const res = await saveNewNote(note, edit);
    // Members' ideas said yes to with it (371): the lists read them again, also when it went by itself later.
    if (!res.error && note.ideas?.length) {
      noteIdeasSent(note.ideas);
      notifySuggestionsChanged();
    }
    return res;
  }
  if (edit.was) return saveEdit(note, before, edit.was, edit.tried);
  return saveWhole(note, before, edit.tried?.people);
}

/**
 * Who is asked to practice (370), written in one go: with somebody no longer in the band it is refused for all of
 * them. Then it goes to who is still there; with nobody left, or refused for something else, nothing half sent stays.
 */
async function askPeople(note: RehearsalNote): Promise<WriteResult> {
  const all = await saveAssignees(note, []);
  if (!all.error || isKeepable(all.error) || (all.status ?? 0) >= 500 || !(all.error as { code?: string }).code) return all;
  const { data, error } = await supabase.from('band_members').select('user_id').eq('band_id', note.bandId);
  if (error) return result({ error });
  const here = new Set(((data ?? []) as { user_id: string }[]).map((m) => m.user_id));
  const left = note.assignees.filter((a) => here.has(a.userId));
  if (left.length && left.length < note.assignees.length) {
    const some = await saveAssignees({ ...note, assignees: left }, []);
    if (!some.error) return { error: null, people: left.map((a) => a.userId) };
  }
  await supabase.from('rehearsal_notes').delete().eq('id', note.id);
  return all;
}

async function saveNewNote(note: RehearsalNote, { was, tried }: NoteEdit): Promise<WriteResult> {
  const ins = await insertNote(note);
  if (!ins.error) return isAsk(note) ? askPeople(note) : saveAssignees(note, []);
  if (!alreadyThere(ins.error)) return result(ins);
  // An earlier send of it landed, its answer lost: the band may have worked on it since.
  // Only what changed here after its first version is written.
  const first = was ?? note;
  const got = await supabase.from('rehearsal_notes').select(`${EDITABLE_NOTE_FIELDS.join(', ')}, rehearsal_note_assignees(user_id)`).eq('id', note.id);
  if (got.error) return result(got);
  const there = got.data?.[0] as unknown as (Partial<Record<NoteField, unknown>> & { rehearsal_note_assignees?: unknown[] }) | undefined;
  if (!there) return notEditable('rehearsal_note_not_editable');
  // Neither what it said first nor anything I wrote since: someone else changed the same thing.
  // Theirs stays, mine goes to the refused list with its words.
  const theirs = fieldsToSend(note, first, tried).some(
    (k) => ![noteField(first, k), noteField(note, k), ...(tried?.values?.[k] ?? [])].includes(there[k] ?? null),
  );
  if (theirs) return notEditable('rehearsal_note_changed');
  if (isAsk(note) && !there.rehearsal_note_assignees?.length) return askPeople(note);
  // For members, with nobody on it: only the note had landed, its people hadn't.
  const people = there.scope === 'members' && !there.rehearsal_note_assignees?.length ? [] : assignedTo(first);
  return saveEdit(note, people, first, tried);
}

/** What this edit changed, or an earlier version of it did. */
const fieldsToSend = (note: RehearsalNote, was: RehearsalNote, tried: NoteEdit['tried']): NoteField[] => {
  const changed = changedNoteFields(note, was);
  return EDITABLE_NOTE_FIELDS.filter((k) => changed.includes(k) || tried?.fields.includes(k));
};

async function saveEdit(note: RehearsalNote, before: string[], was: RehearsalNote, tried: NoteEdit['tried']): Promise<WriteResult> {
  const row = toNoteRow(note);
  const fields = fieldsToSend(note, was, tried);
  // Who it is for is one choice. Made for the whole band meanwhile, and I changed its people: it is for
  // all of mine again, put there first (sent again after a lost answer, it still finds it for the band).
  const now = assignedTo(note);
  const then = assignedTo(was);
  if (!fields.includes('scope') && (now.length !== then.length || now.some((u) => !then.includes(u)))) {
    const got = await supabase.from('rehearsal_notes').select('scope').eq('id', note.id);
    if (got.error) return result(got);
    if ((got.data?.[0] as { scope?: string } | undefined)?.scope === 'band') {
      const all = await saveAssignees(note, [], [...before, ...(tried?.people ?? [])]);
      if (all.error) return all;
      fields.push('scope');
    }
  }
  // Nothing but its people changed: the note itself is written as it is (it must be there, and mine to change).
  const changes = fields.length ? Object.fromEntries(fields.map((k) => [k, row[k] ?? null])) : { id: note.id };
  const upd = await supabase.from('rehearsal_notes').update(changes as Partial<typeof row>).eq('id', note.id).select('id');
  if (upd.error) return result(upd);
  // Deleted meanwhile, or no longer mine to change: never made again; the outbox keeps its words in the refused list.
  if (!upd.data?.length) return notEditable('rehearsal_note_not_editable');
  if (note.status !== 'marked' && was.status === 'marked') {
    const open = await openMark(note.id);
    if (open.error) return open;
  }
  return saveAssignees(note, before, tried?.people);
}

/** Queued by an older build, which didn't say what the edit was made on: the whole note. */
async function saveWhole(note: RehearsalNote, before: string[], people?: string[]): Promise<WriteResult> {
  const row = toNoteRow(note);
  const changes = Object.fromEntries(EDITABLE_NOTE_FIELDS.filter((k) => k in row).map((k) => [k, row[k]])) as Partial<typeof row>;
  const update = () => supabase.from('rehearsal_notes').update(changes).eq('id', note.id).select('id');
  const upd = await update();
  if (upd.error) return result(upd);
  let there = !!upd.data?.length;
  if (!there) {
    const ins = await insertNote(note);
    if (alreadyThere(ins.error)) {
      // Already there. Saved meanwhile by this same change from another tab (both replayed
      // it, #296 round 8): the update now finds it, a success. Still no row it may change:
      // this account may no longer edit it (admin rights gone meanwhile, someone else's
      // note), a refusal for good: the outbox keeps its text in the refused list (round 5).
      const again = await update();
      if (again.error) return result(again);
      if (!again.data?.length) return notEditable('rehearsal_note_not_editable');
      there = true;
    } else if (ins.error) return result(ins);
  }
  if (there && note.status !== 'marked') {
    const open = await openMark(note.id);
    if (open.error) return open;
  }
  return saveAssignees(note, before, people);
}

const sameNote = (a: RehearsalNote, b: RehearsalNote): boolean => !changedNoteFields(a, b).length && [...assignedTo(a)].sort().join() === [...assignedTo(b)].sort().join();

/** `was`: as it was here when it was deleted. Changed by somebody else since, it stays, and is asked about in "Not saved". */
export async function deleteNote(id: string, was?: RehearsalNote[]): Promise<WriteResult> {
  if (was?.length) {
    const { data, error, status } = await supabase.from('rehearsal_notes').select(SELECT).eq('id', id).maybeSingle();
    if (error) return { error, status };
    if (!data) return { error: null };
    const now = fromNoteRow(data);
    const me = deviceAccount();
    if (me && now && !was.some((w) => sameNote(w, now))) {
      const title = now.body?.trim().slice(0, 60) || now.songTitle || t('Rehearsal note');
      const asked = keepRefused(me, { kind: 'delete', key: `rehearsalNote:${id}`, what: 'rehearsalNote', ids: [id], title }, 'refused', 'changed');
      // No room to ask: it waits, and is not deleted.
      return { error: { code: 'BW_CHANGED_SINCE', message: 'Changed since.' }, status: asked ? 409 : 503 };
    }
  }
  return result(await supabase.from('rehearsal_notes').delete().eq('id', id));
}

/** Practised (or not) by me. */
export async function setPractised(noteId: string, userId: string, practised: boolean): Promise<WriteResult> {
  return result(
    await supabase
      .from('rehearsal_note_assignees')
      .update({ practised_at: practised ? new Date().toISOString() : null })
      .eq('note_id', noteId)
      .eq('user_id', userId),
  );
}

/** OK (confirmed at a rehearsal) or back to open. */
export async function setNoteOk(noteId: string, ok: boolean): Promise<WriteResult> {
  return result(await supabase.from('rehearsal_notes').update({ status: ok ? 'ok' : 'open' }).eq('id', noteId));
}

// ── Hidden from my Home (200, plan live v2 Q4) ────────────────────────────

/** 200 not applied yet: the table isn't there (Postgres, or PostgREST's schema cache). */
const isMissingHiddenTable = (error: unknown) => {
  const e = (error && typeof error === 'object' ? error : {}) as { code?: unknown; message?: unknown };
  const msg = String(e.message ?? '');
  return e.code === '42P01' || e.code === 'PGRST205' || (/rehearsal_note_hidden/.test(msg) && /not find|does not exist/i.test(msg));
};

/** The notes I hid from Home (any band); `null` when they couldn't be read. RLS keeps the rows mine; the filter says so too. */
export async function fetchMyHiddenNotes(userId: string): Promise<Set<string> | null> {
  const { data, error } = await supabase
    .from('rehearsal_note_hidden')
    .select('note_id')
    .eq('user_id', userId)
    .order('hidden_at', { ascending: false })
    .limit(1000);
  if (error || !Array.isArray(data)) return null;
  return new Set(data.map((r) => (r as { note_id?: unknown }).note_id).filter((v): v is string => typeof v === 'string'));
}

/**
 * Hide a note from my Home, or show it there again. Idempotent (the outbox
 * may send it twice). With 200 not applied yet it is kept on this device
 * only (useBandNotes' copy) and counts as sent, so it never waits forever.
 */
export async function setNoteHidden(noteId: string, userId: string, hidden: boolean): Promise<WriteResult> {
  const r = hidden
    ? await supabase
        .from('rehearsal_note_hidden')
        .upsert({ note_id: noteId, user_id: userId }, { onConflict: 'note_id,user_id', ignoreDuplicates: true })
    : await supabase.from('rehearsal_note_hidden').delete().eq('note_id', noteId).eq('user_id', userId);
  if (r.error && isMissingHiddenTable(r.error)) return { error: null };
  return result(r);
}
