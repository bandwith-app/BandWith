/**
 * Writes an edit of an event's own fields only over the ones it was made on
 * (second audit E1): the row is read, compared (eventRowChange.ts), and
 * written only if nobody saved it in between (its updated_at, which the
 * database moves at every write). A field changed on both sides writes nothing
 * at all: the caller asks, or files it in "Not saved".
 */
import { supabase } from '@/lib/supabase';
import { compareRow, hasRowChange, movedClashes, type EventRow, type RowClash, type RowEdit } from '@/lib/eventRowChange';
import { eventStartTime } from '@/lib/inviteWhen';
import { EVENT_PRIVATE_COLUMNS, getEventPrivate } from './eventPrivate';

const COLUMNS =
  'id, status, updated_at, title, event_type, event_date, date, start_time, time, end_time, load_in_time, soundcheck_time, ' +
  'venue_name, venue_address, venue_city, indoor_outdoor, notes, estimated_guests, performance_minutes, not_needed, dress_code, ' +
  'set_count, meal_included, meal_time, meal_place, arrival_notes, on_site, is_recurring, recurrence_rule';

export type RowSaveOutcome =
  /** `row`: the event as it is now. */
  | { kind: 'saved'; row: EventRow }
  /** Changed on both sides: nothing was written. */
  | { kind: 'clash'; clashes: RowClash[]; row: EventRow }
  | { kind: 'error'; error: unknown };

const isPrivate = (column: string) => (EVENT_PRIVATE_COLUMNS as readonly string[]).includes(column);

/** The row as it is now. Throws when it can't be read, or is gone. */
async function readRow(eventId: string, edit: RowEdit): Promise<EventRow> {
  const { data, error } = await supabase.from('events').select(COLUMNS).eq('id', eventId).maybeSingle();
  if (error) throw error;
  if (!data) throw Object.assign(new Error('The event is not there any more'), { code: 'PGRST116' });
  const { date, time, ...stored } = data as unknown as EventRow;
  // Older rows keep the day in `date` and the start in `time`.
  const row: EventRow = { ...stored, event_date: stored.event_date ?? date ?? null, start_time: eventStartTime({ start_time: stored.start_time as string | null, time: time as string | null }) };
  // The client's details and the fee: only for who manages the event (078), and only when they are part of the edit.
  if (!Object.keys(edit.updates).some(isPrivate)) return row;
  const { data: rows, error: privateError } = await getEventPrivate([eventId]);
  if (privateError) throw privateError;
  return { ...row, ...rows.find((r) => r.event_id === eventId)?.private };
}

/** Only the fields the edit is about: one that can't be read here is never taken for a change made by someone else. */
const checkable = (edit: RowEdit, row: EventRow): RowEdit => ({
  ...edit,
  opened: Object.fromEntries(Object.entries(edit.opened).filter(([c]) => !isPrivate(c) || c in row)),
});

/** What was changed on both sides, before anything is written. `movedTo`: "Only this date" of a series, to that day. */
export async function rowClashes(eventId: string, edit: RowEdit, movedTo?: string): Promise<RowClash[]> {
  if (!movedTo && !hasRowChange(edit.updates)) return [];
  const row = await readRow(eventId, edit);
  return movedTo ? movedClashes(checkable(edit, row), row, movedTo) : compareRow(checkable(edit, row), row).clashes;
}

export async function saveEventRow(eventId: string, edit: RowEdit): Promise<RowSaveOutcome> {
  try {
    let refusedAt: unknown;
    for (let tries = 0; tries < 5; tries++) {
      const row = await readRow(eventId, edit);
      const { write, clashes } = compareRow(checkable(edit, row), row);
      if (clashes.length > 0) return { kind: 'clash', clashes, row };
      if (!hasRowChange(write)) return { kind: 'saved', row };
      const at = row.updated_at ?? null;
      // The same row twice, and it was not written: the server doesn't let this account change it.
      if (tries > 0 && at === refusedAt) break;
      const update = supabase.from('events').update(write).eq('id', eventId);
      const { data, error } = await (at === null ? update.is('updated_at', null) : update.eq('updated_at', at as string)).select('id');
      if (error) return { kind: 'error', error };
      if (Array.isArray(data) && data.length > 0) return { kind: 'saved', row: { ...row, ...write } };
      refusedAt = at;
    }
    return { kind: 'error', error: Object.assign(new Error('The event was not updated'), { code: 'PGRST116' }) };
  } catch (error) {
    return { kind: 'error', error };
  }
}
