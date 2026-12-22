/**
 * Rehearsal notes (migration 132). Reads are by rehearsal occurrence (Live
 * mode, the rehearsal page) or by band (To practice, A3); writes are
 * idempotent upserts by the note's own id, so the offline outbox can replay.
 */
import { supabase } from '@/lib/supabase';
import { assignedTo, changedNoteFields, EDITABLE_NOTE_FIELDS, fromNoteRow, toNoteRow, type RehearsalNote } from '@/lib/rehearsalNotes';
import type { NoteEdit } from '@/lib/rehearsalNotesOutbox';

/** Must match the SELECT grants in 132 + 167 (rehearsalNotesMigration.test.ts). */
export const NOTE_COLUMNS =
  'id, band_id, event_id, occurrence_date, session_id, song_id, song_title, preset, section, line, body, scope, status, marked_at_s, created_by, ok_by, ok_at, created_at, updated_at';
export const ASSIGNEE_COLUMNS = 'note_id, user_id, practised_at';

const SELECT = `${NOTE_COLUMNS}, rehearsal_note_assignees(${ASSIGNEE_COLUMNS})`;

const parse = (rows: unknown): RehearsalNote[] =>
  Array.isArray(rows) ? rows.map(fromNoteRow).filter((n): n is RehearsalNote => !!n) : [];

/** Notes of one rehearsal occurrence; `null` when they couldn't be read (offline). */
export async function fetchOccurrenceNotes(eventId: string, date: string): Promise<RehearsalNote[] | null> {
  const { data, error } = await supabase
    .from('rehearsal_notes')
    .select(SELECT)
    .eq('event_id', eventId)
    .eq('occurrence_date', date)
    .order('created_at', { ascending: true });
  return error ? null : parse(data);
}

/** A band's notes that are not OK yet (To practice, From last time). */
export async function fetchOpenBandNotes(bandId: string): Promise<RehearsalNote[] | null> {
  const { data, error } = await supabase
    .from('rehearsal_notes')
    .select(SELECT)
    .eq('band_id', bandId)
    .neq('status', 'ok')
    .order('created_at', { ascending: false })
    .limit(300);
  return error ? null : parse(data);
}

/** A write's error and its HTTP status (the outbox keeps a note on a 503, audit 06 #5). */
type WriteResult = { error: unknown; status?: number };
const result = (r: { error: unknown; status?: number }): WriteResult => ({ error: r.error, status: r.status });

/**
 * Save a note and its assignees. `before` = the assignees saved until now
 * (removed ones are deleted, new ones added). `edit`: what it was made on;
 * only what it changed is sent, so what someone else did meanwhile stays
 * (final audit M6). Same call twice = no change.
 */
export async function saveNote(note: RehearsalNote, before: string[], edit: NoteEdit = {}): Promise<WriteResult> {
  // Update first, insert when it isn't there yet: an upsert would run the
  // insert guard on a note that is already OK (132 refuses a new OK note).
  const row = toNoteRow(note);
  const { was, tried } = edit;
  const fields = was ? EDITABLE_NOTE_FIELDS.filter((k) => tried?.fields.includes(k) || changedNoteFields(note, was).includes(k)) : EDITABLE_NOTE_FIELDS.filter((k) => k in row);
  const changes = Object.fromEntries(fields.map((k) => [k, row[k] ?? null])) as Partial<typeof row>;
  // Nothing but its people changed: the note itself is written as it is (it must be there, and mine to change).
  const update = () => supabase.from('rehearsal_notes').update(fields.length ? changes : { id: note.id }).eq('id', note.id).select('id');
  const upd = await update();
  if (upd.error) return result(upd);
  let there = !!upd.data?.length;
  if (!there) {
    // A new note is never OK yet: its OK, if any, waits behind it.
    const ins = await supabase.from('rehearsal_notes').insert({ ...row, status: row.status === 'ok' ? 'open' : row.status });
    if (ins.error && (ins.error as { code?: string }).code === '23505') {
      // Already there. Saved meanwhile by this same change from another tab (both replayed
      // it, #296 round 8): the update now finds it, a success. Still no row it may change:
      // this account may no longer edit it (admin rights gone meanwhile, someone else's
      // note), a refusal for good: the outbox keeps its text in the refused list (round 5).
      const again = await update();
      if (again.error) return result(again);
      if (!again.data?.length) return { error: { code: '42501', message: 'rehearsal_note_not_editable' }, status: 403 };
      there = true;
    } else if (ins.error) return result(ins);
  }
  // Written, a mark becomes a note. Only a mark: one an admin marked OK meanwhile stays OK.
  if (there && note.status !== 'marked' && (!was || was.status === 'marked')) {
    const open = await supabase.from('rehearsal_notes').update({ status: 'open' }).eq('id', note.id).eq('status', 'marked');
    if (open.error) return result(open);
  }
  // Someone an earlier version added or took off may be on the server or not: set as they are now.
  const want = assignedTo(note);
  const people = tried?.people ?? [];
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

export async function deleteNote(id: string): Promise<WriteResult> {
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
