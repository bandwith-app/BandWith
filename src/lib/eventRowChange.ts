/**
 * What an edit changed in an event's own fields, over what it opened with
 * (second audit E1). The Edit page and the cards wrote back everything they
 * held: another admin moved the gig to Sunday while it was open, and a save of
 * the notes put it back on Saturday. Now only the fields changed here are
 * written, and only over the ones they were made on: a field changed on both
 * sides is not saved, and the person picks one (ChangedMeanwhileSheet online,
 * "Not saved" from the offline queue).
 *
 * Fields that only make sense together are one unit: the date with its times,
 * the venue with its address, the repeat with its rule, the sets with their
 * length, the meal with its time and place.
 */
import { eventStartTime } from '@/lib/inviteWhen';
import { mergeRecurrenceRule } from '@/lib/recurrenceSkips';
import { savedValue, type EditableEvent } from '@/lib/eventOverviewEdit';
import { notNeededOf } from '@/lib/readiness';
import { t } from '@/lib/i18n';

export type EventRow = Record<string, unknown>;

/** `updates`: what to write. `opened`: the fields as the editor opened with them. */
export interface RowEdit {
  updates: EventRow;
  opened: EventRow;
}

/** A unit changed on both sides: mine and theirs, whole. */
export interface RowClash {
  unit: string;
  mine: EventRow;
  theirs: EventRow;
  /** A repeating event: its date is the first of the series, whatever date it was opened on. */
  series?: boolean;
  /** When theirs was saved, if read. */
  at?: string;
}

const UNITS: Record<string, readonly string[]> = {
  when: ['event_date', 'start_time', 'end_time'],
  place: ['venue_name', 'venue_address', 'venue_city'],
  repeat: ['is_recurring', 'recurrence_rule'],
  // 359: the length is all the sets together, so one without the other says something else.
  play: ['set_count', 'performance_minutes'],
  meal: ['meal_included', 'meal_time', 'meal_place'],
};
/** A series' first date moved here and its repeat changed there (or the other way round): "after N times" counts from that date. */
const SERIES = [...UNITS.when, ...UNITS.repeat];
const SINGLES = [
  'title', 'event_type', 'load_in_time', 'soundcheck_time', 'indoor_outdoor', 'notes', 'estimated_guests',
  'dress_code', 'arrival_notes', 'on_site', 'client_name', 'client_phone', 'client_email', 'fee', 'not_needed',
] as const;
/** Every field checked. `venue` is venue_name's older copy: written with it, never compared. */
export const CHECKED_COLUMNS: readonly string[] = [...SERIES, ...UNITS.place, ...UNITS.play, ...UNITS.meal, ...SINGLES];

const columnsOf = (unit: string): readonly string[] => (unit === 'series' ? SERIES : UNITS[unit] ?? [unit]);
const unitOf = (column: string): string => Object.keys(UNITS).find((u) => UNITS[u].includes(column)) ?? column;

const text = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());
const hhmm = (v: unknown): string => text(v).slice(0, 5);

/** How often, and until when: deleted dates have their own steps and are left out. */
function ruleKey(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return '';
  const r = raw as Record<string, unknown>;
  let freq = String(r.freq || r.frequency || '').toLowerCase();
  let every = Number(r.interval) >= 1 ? Math.floor(Number(r.interval)) : 1;
  if (freq === 'biweekly') { freq = 'weekly'; every = 2; }
  const count = Number(r.count) >= 1 ? Math.floor(Number(r.count)) : 0;
  return [freq, every, text(r.until).slice(0, 10), count].join('/');
}

/** A field in one shape, wherever it comes from: "20:00:00" and "20:00", null and "" are the same. */
function valueOf(row: EventRow, column: string): string {
  switch (column) {
    case 'event_date':
      return text(row.event_date ?? row.date).slice(0, 10);
    case 'start_time':
      return hhmm('time' in row ? eventStartTime(row as { start_time?: string | null; time?: string | null }) : row.start_time);
    case 'end_time':
    case 'load_in_time':
    case 'soundcheck_time':
    case 'meal_time':
      return hhmm(row[column]);
    case 'is_recurring':
      return row.is_recurring ? 'yes' : '';
    case 'recurrence_rule':
      return ruleKey(row.recurrence_rule);
    case 'fee':
      return String(Math.round((Number(row.fee) || 0) * 100));
    case 'title': {
      // The app shows its own words for an event with no title.
      const title = text(row.title);
      return title === t('Untitled Event') ? '' : title;
    }
    case 'event_type':
      return text(row.event_type).toLowerCase();
    case 'not_needed':
      return [...notNeededOf(row.not_needed)].sort().join();
    case 'on_site':
      return Array.isArray(row.on_site) ? row.on_site.map(text).filter(Boolean).sort().join('\n') : '';
    default:
      return text(row[column]);
  }
}

const same = (column: string, a: EventRow, b: EventRow): boolean => valueOf(a, column) === valueOf(b, column);
/** The same value for every field of the unit? */
export const sameUnit = (unit: string, a: EventRow, b: EventRow): boolean => columnsOf(unit).every((c) => same(c, a, b));
const pick = (row: EventRow, columns: readonly string[]): EventRow =>
  Object.fromEntries(columns.filter((c) => c in row).map((c) => [c, row[c]]));
const without = (row: EventRow, columns: readonly string[]): EventRow =>
  Object.fromEntries(Object.entries(row).filter(([c]) => !columns.includes(c)));

/** The event's fields as an editor opened with them. */
export function openedRow(ev: EditableEvent): EventRow {
  return {
    ...Object.fromEntries(CHECKED_COLUMNS.map((c) => [c, savedValue(ev, c) ?? null])),
    // As stored: savedValue gives the repeat as the form would write it.
    recurrence_rule: ev.recurrence_rule ?? null,
    // Whose it is: never compared.
    ...(ev.band_id ? { band_id: ev.band_id } : {}),
  };
}

/** The edit as the offline queue keeps it: only the opened fields it needs, not the whole event (the client's phone, for a new title). */
export function editToQueue({ updates, opened }: RowEdit): RowEdit {
  const units = new Set(Object.keys(updates).map(unitOf));
  // The date and the repeat always: a series is one by them, and new to-dos count from the date.
  return { updates, opened: pick(opened, CHECKED_COLUMNS.filter((c) => SERIES.includes(c) || units.has(unitOf(c)))) };
}

/** The fields the form changed: `before` is what it would write untouched, `after` what it writes now. */
export function changedInForm(before: EventRow, after: EventRow, opened: EventRow): EventRow {
  const out: EventRow = {};
  for (const column of Object.keys(after)) {
    if (!CHECKED_COLUMNS.includes(column)) continue;
    if (!same(column, column in before ? before : opened, after)) out[column] = after[column];
  }
  if ('venue_name' in out) out.venue = out.venue_name;
  return out;
}

/** What to write over `current`, and what was changed on both sides. */
export function compareRow({ updates, opened }: RowEdit, current: EventRow): { write: EventRow; clashes: RowClash[] } {
  const mine = Object.keys(updates).filter((c) => c in opened && CHECKED_COLUMNS.includes(c) && !same(c, updates, opened));
  const theirs = Object.keys(opened).filter((c) => CHECKED_COLUMNS.includes(c) && !same(c, opened, current));
  let units = [...new Set(mine.map(unitOf))];
  const repeats = !!(opened.is_recurring || current.is_recurring || updates.is_recurring);
  const date = (cols: string[]) => cols.includes('event_date');
  const repeat = (cols: string[]) => cols.some((c) => UNITS.repeat.includes(c));
  if (repeats && ((date(mine) && repeat(theirs)) || (repeat(mine) && date(theirs)))) {
    units = ['series', ...units.filter((u) => u !== 'when' && u !== 'repeat')];
  }

  // Not one of the checked fields (the setlist's link, for one): written as it is.
  const write: EventRow = Object.fromEntries(
    Object.entries(updates).filter(([c]) => c !== 'venue' && !c.startsWith('_') && !(c in opened && CHECKED_COLUMNS.includes(c))),
  );
  const clashes: RowClash[] = [];
  for (const unit of units) {
    const columns = columnsOf(unit);
    const changed = mine.filter((c) => columns.includes(c));
    if (unit === 'not_needed') {
      // One check at a time, so never a question: what was left out or brought back here goes over the list as it is now.
      const [was, wants, now] = [opened, updates, current].map((r) => notNeededOf(r.not_needed));
      const next = [...now.filter((k) => wants.includes(k) || !was.includes(k)), ...wants.filter((k) => !was.includes(k) && !now.includes(k))];
      // A check a later version knows stays as it is.
      const others = (Array.isArray(current.not_needed) ? (current.not_needed as string[]) : []).filter((k) => notNeededOf([k]).length === 0);
      if (!same('not_needed', { not_needed: next }, current)) write.not_needed = [...next, ...others];
      continue;
    }
    // Mine already (an earlier send whose answer was lost, or the same change made there).
    if (changed.every((c) => same(c, updates, current))) continue;
    if (theirs.some((c) => columns.includes(c))) {
      clashes.push({ unit, mine: { ...pick(opened, columns), ...pick(updates, columns) }, theirs: shown(current, columns), ...(repeats && columns.includes('event_date') ? { series: true } : {}) });
      continue;
    }
    for (const c of changed) if (!same(c, updates, current)) write[c] = updates[c];
  }
  if ('venue_name' in write) write.venue = write.venue_name;
  if ('is_recurring' in write || 'recurrence_rule' in write) {
    if ('is_recurring' in updates) write.is_recurring = updates.is_recurring;
    write.recurrence_rule = wholeRule(current.recurrence_rule, 'recurrence_rule' in updates ? updates.recurrence_rule : opened.recurrence_rule);
  }
  const at = typeof current.updated_at === 'string' ? { at: current.updated_at } : {};
  return { write, clashes: clashes.map((c) => ({ ...c, ...at })) };
}

/**
 * "Only this date" (`to`): a copy of the series for that date, with the edits in it. Its date is its
 * own, so the series' never clashes; the times shown with it do, also when only the date was moved.
 */
export function movedClashes(edit: RowEdit, current: EventRow, to: string): RowClash[] {
  const clashes = compareRow(edit, current).clashes.filter((c) => c.unit !== 'when');
  const times = ['start_time', 'end_time'];
  const mine = { event_date: to, ...pick(edit.opened, times), ...pick(edit.updates, times) };
  const theirs = { ...shown(current, times), event_date: to };
  const moved = times.some((c) => !same(c, edit.opened, current)) && times.some((c) => !same(c, mine, current));
  const at = typeof current.updated_at === 'string' ? { at: current.updated_at } : {};
  return moved ? [{ unit: 'when', mine, theirs, ...at }, ...clashes] : clashes;
}

/** The stored rule with this repeat and this end; the dates deleted there stay deleted. */
function wholeRule(stored: unknown, next: unknown): unknown {
  if (!next || typeof next !== 'object') return null;
  return mergeRecurrenceRule(stored, { until: null, count: null, ...(next as Record<string, unknown>) });
}

/** `current`'s fields under their own names (older rows keep the start in `time`, the day in `date`). */
function shown(current: EventRow, columns: readonly string[]): EventRow {
  const row: EventRow = {};
  for (const c of columns) row[c] = c === 'start_time' ? valueOf(current, c) || null : c === 'event_date' ? current.event_date ?? current.date ?? null : current[c] ?? null;
  return row;
}

/** The person picked one: mine goes over theirs, or theirs stays. */
export function settleClash(edit: RowEdit, clash: RowClash, keep: 'mine' | 'theirs'): RowEdit {
  const columns = columnsOf(clash.unit);
  const opened = { ...edit.opened, ...clash.theirs };
  return keep === 'mine'
    ? { opened, updates: { ...edit.updates, ...clash.mine } }
    : { opened, updates: without(edit.updates, clash.unit === 'place' ? [...columns, 'venue'] : columns) };
}

/** Anything left to write? */
export const hasRowChange = (updates: EventRow): boolean => Object.keys(updates).some((c) => !c.startsWith('_'));
