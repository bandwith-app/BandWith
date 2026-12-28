import type { DroppedMutation } from './syncQueue';
import type { RefusedEventChange } from '@/lib/liveOutbox';
import type { FeeSave } from '@/lib/services/eventFees';
import type { QueuedEventExtras } from './eventExtras';
import { clockLabel } from '@/lib/clock';
import { dateName } from '@/lib/i18n';
import { feeNoteOf } from '@/lib/gigAmount';
import type { EventRow, RowClash } from '@/lib/eventRowChange';
import { clashLabel, unitLabel, unitText } from '@/lib/eventRowWords';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** The event fields a person edits, with the words for each (values shown when short). */
const FIELDS: Array<[key: string, label: string, kind?: 'time']> = [
  ['title', 'title'],
  ['event_date', 'date'],
  ['start_time', 'start time', 'time'],
  ['end_time', 'end time', 'time'],
  ['load_in_time', 'load-in', 'time'],
  ['soundcheck_time', 'soundcheck', 'time'],
  ['venue_name', 'venue'],
  ['venue', 'venue'],
  ['venue_address', 'address'],
  ['fee', 'fee'],
  ['notes', 'notes'],
];

type TitleOf = (eventId: string) => string | undefined;
let titleOfEvent: TitleOf = () => undefined;
/** The app's titles by event id: a change is filed by whoever sends the queue (final audit M1), with the gig's name. */
let dayOfEvent: TitleOf = () => undefined;
/** `dayOf`: its date, "YYYY-MM-DD". */
export const setEventTitles = (titleOf: TitleOf, dayOf: TitleOf = () => undefined): void => {
  titleOfEvent = titleOf;
  dayOfEvent = dayOf;
};
export const eventTitleOf: TitleOf = (eventId) => titleOfEvent(eventId);
/** "Rooftop Session · Sat, Dec 26": which one it is, also with two of the same name. `title`: the one it is changed to. */
export const eventNameOf = (eventId: string | null | undefined, title?: string): string | undefined => {
  const name = title || (eventId ? titleOfEvent(eventId)?.trim() : '');
  if (!name) return undefined;
  const [y, m, d] = (eventId ? dayOfEvent(eventId) ?? '' : '').slice(0, 10).split('-').map(Number);
  return y && m && d ? `${name} · ${dateName(new Date(y, m - 1, d), { weekday: 'short', month: 'short', day: 'numeric' })}` : name;
};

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
    feeSave?: FeeSave;
  };
  const data = (m.type === 'create_event' ? p.eventData : p.updates) ?? {};
  const eventId = p.eventId ?? p.clientId;
  // A lineup with the names and symbol of its sheet: whoever was added is named, with the fee typed for them.
  const sheet = p.extras?.lineupSheet as QueuedEventExtras['lineupSheet'];
  const own = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : undefined;
  const title = own ?? (eventId ? titleOf(eventId) : undefined) ?? (p.feeSave?.title?.trim() || sheet?.title?.trim() || undefined) ?? t('A gig or rehearsal');
  const seen = new Set<string>();
  const fields: string[] = [];
  const say = (field: string, value: string) => fields.push(t('{field}: {value}', { field, value }));
  const money = (n: unknown) => `${p.feeSave?.symbol ?? sheet?.symbol ?? ''}${Number(n) || 0}`;
  for (const [key, label, kind] of FIELDS) {
    // A new gig's title is its name, already at the start of the line.
    if (!(key in data) || seen.has(label) || (m.type === 'create_event' && key === 'title')) continue;
    seen.add(label);
    const v = data[key];
    if (key === 'fee' && p.feeSave) {
      say(t(label), data.payment_status === 'tbd' ? t('TBD') : money(v));
      continue;
    }
    const shown = kind === 'time' ? clockLabel(typeof v === 'string' ? v : undefined) : typeof v === 'string' || typeof v === 'number' ? String(v) : '';
    const word = t(label);
    fields.push(shown && shown.length <= 40 ? t('{field}: {value}', { field: word, value: shown }) : word);
  }
  // The fields with no word of their own above, as the choice between two versions names them.
  if (m.type === 'update_event') {
    for (const [unit, ...keys] of [
      ['client_name'], ['indoor_outdoor'], ['estimated_guests'], ['play', 'set_count', 'performance_minutes'], ['not_needed'], ['dress_code'],
      ['meal', 'meal_included', 'meal_time', 'meal_place'], ['arrival_notes'], ['on_site'], ['client_phone'], ['client_email'], ['repeat', 'recurrence_rule'],
    ]) {
      if ((keys.length ? keys : [unit]).some((k) => k in data)) say(unitLabel(unit, t), unitText(unit, data, t));
    }
  }
  // Everything typed in the fee and lineup sheets, whole: it is there to be typed again.
  if (p.feeSave) {
    for (const m of p.feeSave.members) if (m.fee !== m.expected) say(m.name || t('Unknown musician'), money(m.fee));
    const reason = feeNoteOf(data.internal_notes as string | undefined);
    if (reason) say(t('why it differs from the quote'), reason);
  }
  const names = p.feeSave?.lineup ?? sheet?.names ?? [];
  if (p.feeSave || sheet) {
    const base = (p.extras?.lineupBase as string[] | undefined) ?? [];
    for (const r of (p.extras?.lineup as { user_id: string; fee?: number }[] | undefined) ?? []) {
      // Someone added in the same sheet, with the fee typed for them.
      if (!base.includes(r.user_id) && !p.feeSave?.members.some((x) => x.user_id === r.user_id)) say(names.find((x) => x.user_id === r.user_id)?.name || t('Unknown musician'), money(r.fee));
    }
    if (names.length) say(t('lineup'), names.map((x) => x.name).join(', '));
  }
  // The to-dos added or renamed, whole: only the words typed here say what they were.
  const tasks = (p.extras?.tasks as QueuedEventExtras['tasks'])?.drafts.filter((d) => d.title?.trim() && (!d.id || d.title.trim() !== d.was?.title.trim())) ?? [];
  if (tasks.length) say(t('to-dos'), tasks.map((d) => d.title.trim()).join(', '));
  // More than those: one taken out, or given to someone else.
  const { drafts: allTasks = [], originalIds = [] } = (p.extras?.tasks as QueuedEventExtras['tasks']) ?? {};
  const moreTasks = originalIds.some((id) => !allTasks.some((d) => d.id === id)) ||
    allTasks.some((d) => d.id && (d.dueOffset != null || d.dueDate !== undefined || d.done !== undefined)) ||
    allTasks.some((d) => d.id && d.assigneeIds && [...d.assigneeIds].sort().join() !== [...(d.was?.assigneeIds ?? [])].sort().join());
  const others = Object.keys(p.extras ?? {}).filter((k) => !(k === 'tasks' && tasks.length && !moreTasks) && !(names.length && k.startsWith('lineup')) && !['lineupSheet', 'invite', 'removal', 'subs'].includes(k));
  if (others.length) fields.push(t('lineup, setlist or to-dos'));
  if (p.extras?.subs) fields.push(t('subs not asked'));
  // All the rest was saved: only a notice was not sent.
  const { invite, removal, subs: _subs, ...rest } = (p.extras ?? {}) as QueuedEventExtras;
  if (m.payload?.extrasOnly && Object.keys(rest).length === 0) {
    if (invite) fields.push(t('the invites to the lineup were not sent'));
    if (removal) fields.push(t('the notice to who was taken off the lineup was not sent'));
  }
  const action = m.type === 'create_event' ? 'create' : m.type === 'delete_event' ? 'delete' : 'update';
  return { kind: 'eventChange', action, ...(eventId ? { eventId } : {}), title, fields, ...(p.feeSave || sheet ? { feeRequest: p.feeSave?.requestId ?? m.id } : {}) };
}

/**
 * A field of the event someone else changed too, met by a queued edit (second audit E1): both
 * versions, for the "Not saved" list, where the person picks one. `row`: the event as it is now.
 */
export function clashedEventChange(
  id: string,
  eventId: string,
  clash: RowClash,
  row: EventRow,
  p: { editedAs?: 'gig' | 'quote'; isPersonalGig?: boolean; personalGigInput?: Record<string, unknown> },
  t: T,
): RefusedEventChange {
  return {
    kind: 'eventChange',
    action: 'update',
    eventId,
    title: (typeof row.title === 'string' && row.title.trim()) || t('A gig or rehearsal'),
    fields: [t('{field}: {value}', { field: clashLabel(clash, t), value: unitText(clash.unit, clash.mine, t) })],
    clash: {
      id,
      ...clash,
      ...(p.editedAs ? { editedAs: p.editedAs } : {}),
      ...(p.isPersonalGig && p.personalGigInput ? { personalGig: p.personalGigInput } : {}),
    },
  };
}

/** "Use mine" in "Not saved": the change again, now over theirs (syncQueue's update_event). */
export function mineAgainPayload(op: RefusedEventChange): Record<string, unknown> | null {
  const c = op.clash;
  if (!c || !op.eventId) return null;
  return {
    eventId: op.eventId,
    updates: { ...c.mine, _isPendingSync: true },
    opened: c.theirs,
    ...(c.editedAs ? { editedAs: c.editedAs } : {}),
    ...(c.personalGig ? { isPersonalGig: true, personalGigInput: c.personalGig } : {}),
  };
}

/** Why it is in the "Not saved" list, when someone else's change is the reason. */
export const refusedReason = (d: DroppedMutation): 'changed' | 'cancelled' | undefined =>
  d.changed === 'cancelled' ? 'cancelled' : d.changed ? 'changed' : undefined;

/** The gig these changes are of, when all of them were refused for the same `why`: its fees changed by someone else (282), or it was cancelled. The toast says so. */
export function changedMeanwhile(why: 'fee' | 'cancelled' | 'row', dropped: DroppedMutation[], t: T, titleOf: (eventId: string) => string | undefined): string | null {
  if (dropped.length === 0 || dropped.some((d) => d.changed !== why)) return null;
  // By gig, not by title: one save may carry the new title and its fees the old one, and two gigs may share one.
  const ops = dropped.map((d) => refusedEventChange(d, t, titleOf));
  const id = ops[0].eventId;
  return ops.every((op) => op.eventId === id && (id || op.title === ops[0].title)) ? (id && titleOf(id)) || dropped[0].title || ops[0].title : null;
}

/**
 * Where to look when every refused change is of one gig still in the app: that
 * gig's own button ("1 change wasn't saved"). Null: the list in Settings.
 * `listed`: how many the button counts.
 */
export function notSavedOnGig(dropped: DroppedMutation[], listed: number, t: T, titleOf: (eventId: string) => string | undefined): string | null {
  if (dropped.length === 0 || dropped.some((d) => !d.kept || d.mutation.type === 'create_event')) return null;
  const ids = dropped.map((d) => refusedEventChange(d, t, titleOf).eventId);
  if (!ids[0] || ids.some((id) => id !== ids[0]) || titleOf(ids[0]) === undefined) return null;
  return onItsPage(Math.max(listed, dropped.length), t);
}

/** The gig page's own button, by its words ("1 change wasn't saved"). */
const onItsPage = (count: number, t: T): string =>
  t('“{button}” on its page', { button: count > 1 ? t('{n} changes weren’t saved', { n: count }) : t('1 change wasn’t saved') });

/**
 * The same for a gig setlist just refused (someone else's was newer): the
 * newest one in the "Not saved" list, when its gig is still in the app.
 */
export function setlistNotSavedOnGig(refused: { kind: string; eventId?: string }[], t: T, titleOf: (eventId: string) => string | undefined): string | null {
  const eventId = [...refused].reverse().find((op) => op.kind === 'gigSetlist')?.eventId;
  return eventId && titleOf(eventId) !== undefined ? onItsPage(refused.length, t) : null;
}

/** "Friday at The Loft · start time: 9 PM" (the line to read and copy). */
export function eventChangeText(op: RefusedEventChange, t: T): string {
  if (op.action === 'delete') return t('Deleting {title}', { title: op.title });
  if (op.action === 'create') return [t('New: {title}', { title: op.title }), ...op.fields].join(' · ');
  return [op.title, ...op.fields].join(' · ');
}
