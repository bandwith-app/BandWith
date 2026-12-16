import type { DroppedMutation } from './syncQueue';
import type { RefusedEventChange } from '@/lib/liveOutbox';
import { clockLabel } from '@/lib/clock';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** The event fields a person edits, with the words for each (values shown when short). */
const FIELDS: Array<[key: string, label: string, kind?: 'time']> = [
  ['title', 'title'],
  ['event_date', 'date'],
  ['start_time', 'start time', 'time'],
  ['end_time', 'end time', 'time'],
  ['load_in_time', 'load in', 'time'],
  ['soundcheck_time', 'soundcheck', 'time'],
  ['venue_name', 'venue'],
  ['venue', 'venue'],
  ['venue_address', 'address'],
  ['fee', 'fee'],
  ['notes', 'notes'],
];

/** A queued gig or rehearsal change (the queue holds other kinds too, like an invite answer). */
export const isEventMutation = (type: string): boolean => type === 'create_event' || type === 'update_event' || type === 'delete_event';

/**
 * An offline gig or rehearsal change the server kept refusing, as the
 * "Not saved" list keeps it (audit 12-15 C-17): which gig ("Friday at The
 * Loft") and what changed ("start time: 9 PM"), in the person's words,
 * so they can do it again. `titleOf`: the gig's title from what the app has
 * loaded, when the change itself doesn't carry it.
 */
export function refusedEventChange(d: DroppedMutation, t: T, titleOf: (eventId: string) => string | undefined): RefusedEventChange {
  const m = d.mutation;
  const p = (m.payload ?? {}) as {
    eventId?: string;
    clientId?: string;
    eventData?: Record<string, unknown>;
    updates?: Record<string, unknown>;
    extras?: Record<string, unknown>;
  };
  const data = (m.type === 'create_event' ? p.eventData : p.updates) ?? {};
  const eventId = p.eventId ?? p.clientId;
  const own = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : undefined;
  const title = own ?? (eventId ? titleOf(eventId) : undefined) ?? t('A gig or rehearsal');
  const seen = new Set<string>();
  const fields: string[] = [];
  for (const [key, label, kind] of FIELDS) {
    // A new gig's title is its name, already at the start of the line.
    if (!(key in data) || seen.has(label) || (m.type === 'create_event' && key === 'title')) continue;
    seen.add(label);
    const v = data[key];
    const shown = kind === 'time' ? clockLabel(typeof v === 'string' ? v : undefined) : typeof v === 'string' || typeof v === 'number' ? String(v) : '';
    const word = t(label);
    fields.push(shown && shown.length <= 40 ? t('{field}: {value}', { field: word, value: shown }) : word);
  }
  if (p.extras && Object.keys(p.extras).length) fields.push(t('lineup, setlist or to-dos'));
  const action = m.type === 'create_event' ? 'create' : m.type === 'delete_event' ? 'delete' : 'update';
  return { kind: 'eventChange', action, ...(eventId ? { eventId } : {}), title, fields };
}

/** "Friday at The Loft · start time: 9 PM" (the line to read and copy). */
export function eventChangeText(op: RefusedEventChange, t: T): string {
  if (op.action === 'delete') return t('Deleting {title}', { title: op.title });
  if (op.action === 'create') return [t('New: {title}', { title: op.title }), ...op.fields].join(' · ');
  return [op.title, ...op.fields].join(' · ');
}
