/**
 * Editing a gig or rehearsal from its overview (EventDetail), card by card,
 * instead of the separate Edit page. Pure helpers: which card edits which
 * field, and the events-table update each card saves. They write the same
 * columns, with the same rules, as the Edit page did (handleEventCreate in
 * AuthenticatedApp), so the database triggers notify the lineup exactly as
 * before (bw_trg_event_changed: date, time, load-in / soundcheck, venue).
 */
import { addressWithoutCity } from '@/lib/eventAddress';
import { mergeRecurrenceRule } from '@/lib/recurrenceSkips';
import { monthlyOccurrence } from '@/lib/recurrence';
import { readSeriesEnd, withSeriesEnd, type SeriesEnd } from '@/lib/seriesEnds';

export type EditKind = 'gig' | 'rehearsal';

/** The overview cards that open an editor. */
export type EditCard = 'event' | 'venue' | 'lineup' | 'fee' | 'cost' | 'setlist' | 'tasks' | 'notes' | 'band';

/** The cards each kind of event shows an edit action on. */
export const EDIT_CARDS: Record<EditKind, EditCard[]> = {
  gig: ['event', 'venue', 'lineup', 'fee', 'setlist', 'tasks', 'band', 'notes'],
  rehearsal: ['event', 'venue', 'lineup', 'cost', 'setlist', 'tasks', 'notes'],
};

/**
 * Every field of the Edit page (gig: CreateEventModal, rehearsal:
 * RehearsalCreationWizard) and the card that edits it now. `card: null` is a
 * field the Edit page showed but never saved (form-only), so it has nothing
 * to move. `columns`: what the card writes for it.
 */
export const EDIT_PAGE_FIELDS: {
  field: string;
  kinds: EditKind[];
  card: EditCard | null;
  columns?: string[];
}[] = [
  { field: 'title', kinds: ['gig', 'rehearsal'], card: 'event', columns: ['title'] },
  { field: 'eventType', kinds: ['gig'], card: 'event', columns: ['event_type'] },
  { field: 'recurrence', kinds: ['rehearsal'], card: 'event', columns: ['is_recurring', 'recurrence_rule'] },
  { field: 'date', kinds: ['gig', 'rehearsal'], card: 'event', columns: ['event_date'] },
  { field: 'startTime', kinds: ['gig', 'rehearsal'], card: 'event', columns: ['start_time'] },
  { field: 'endTime', kinds: ['gig', 'rehearsal'], card: 'event', columns: ['end_time'] },
  { field: 'loadInTime', kinds: ['gig'], card: 'event', columns: ['load_in_time'] },
  { field: 'soundcheckTime', kinds: ['gig'], card: 'event', columns: ['soundcheck_time'] },
  { field: 'venue', kinds: ['gig', 'rehearsal'], card: 'venue', columns: ['venue_name', 'venue'] },
  { field: 'address', kinds: ['gig', 'rehearsal'], card: 'venue', columns: ['venue_address'] },
  { field: 'city', kinds: ['gig'], card: 'venue', columns: ['venue_city'] },
  { field: 'setting', kinds: ['gig'], card: 'venue', columns: ['indoor_outdoor'] },
  { field: 'clientName', kinds: ['gig'], card: 'notes', columns: ['client_name'] },
  // Shown on the gig page after it is made, and corrected here (case 81).
  { field: 'guests', kinds: ['gig'], card: 'band', columns: ['estimated_guests'] },
  // 359: what who plays needs to know, one card.
  { field: 'forBand', kinds: ['gig'], card: 'band', columns: ['set_count', 'performance_minutes', 'dress_code', 'meal_included', 'meal_time', 'meal_place', 'arrival_notes', 'on_site'] },
  { field: 'clientPhone', kinds: ['gig'], card: 'notes', columns: ['client_phone'] },
  { field: 'clientEmail', kinds: ['gig'], card: 'notes', columns: ['client_email'] },
  // A gig's notes are for the band; a rehearsal's have their own card.
  { field: 'notes', kinds: ['gig'], card: 'band', columns: ['notes'] },
  { field: 'notes', kinds: ['rehearsal'], card: 'notes', columns: ['notes'] },
  { field: 'lineup', kinds: ['gig', 'rehearsal'], card: 'lineup' },
  { field: 'memberFees', kinds: ['gig'], card: 'fee', columns: ['fee'] },
  { field: 'extraBandFee', kinds: ['gig'], card: 'fee', columns: ['fee'] },
  { field: 'feeTbd', kinds: ['gig'], card: 'fee', columns: ['fee', 'payment_status'] },
  { field: 'studioCost', kinds: ['rehearsal'], card: 'cost', columns: ['fee'] },
  { field: 'setlist', kinds: ['gig', 'rehearsal'], card: 'setlist' },
  { field: 'tasks', kinds: ['gig', 'rehearsal'], card: 'tasks' },
  // Shortcuts that fill a card's fields (not stored themselves): in the same card.
  { field: 'lineupPreset', kinds: ['gig'], card: 'lineup' },
  { field: 'setlistTemplate', kinds: ['gig', 'rehearsal'], card: 'setlist' },
  { field: 'taskTemplate', kinds: ['gig', 'rehearsal'], card: 'tasks' },
  // Shown by the Edit page, never saved by it.
  { field: 'sessionType', kinds: ['rehearsal'], card: null },
  { field: 'gearChecklist', kinds: ['rehearsal'], card: null },
];

/** The event as EventDetail has it (EventData), only what the editors read. */
export interface EditableEvent {
  band_id?: string | null;
  title: string;
  eventType?: string;
  date: string;
  /** Opened on a later date of a repeating rehearsal: the series' first date. */
  seriesDate?: string;
  time: string;
  timeSet?: boolean;
  endTime?: string;
  loadInTime?: string;
  soundcheckTime?: string;
  location?: string;
  venueName?: string;
  venueAddress?: string;
  venueCity?: string;
  indoorOutdoor?: string;
  clientName?: string;
  internalNotes?: string;
  notes?: string;
  /** events.estimated_guests (247). */
  guests?: number;
  /** events.performance_minutes (247): unset = start to end. */
  performanceMinutes?: number;
  /** events.not_needed (307): checks this gig goes without. */
  notNeeded?: string[];
  /** 359, "For the band" (lib/forBand.ts). */
  setCount?: number;
  mealIncluded?: boolean;
  mealTime?: string;
  mealPlace?: string;
  arrivalNotes?: string;
  onSite?: string[];
  dressCode?: string;
  clientPhone?: string;
  clientEmail?: string;
  price?: string;
  paymentStatus?: string;
  is_recurring?: boolean;
  recurrence_rule?: { freq?: string; frequency?: string; interval?: number; skip_dates?: string[]; [key: string]: unknown } | null;
}

export type Recurrence = 'once' | 'weekly' | 'biweekly' | 'monthly';

/** The rehearsal's repeat as the wizard offers it ("every 2 weeks" = biweekly). */
export function recurrenceOf(isRecurring?: boolean, rule?: EditableEvent['recurrence_rule']): Recurrence {
  const freq = String(rule?.frequency || rule?.freq || '').toLowerCase();
  if (freq === 'weekly') return (rule?.interval ?? 1) === 2 ? 'biweekly' : 'weekly';
  if (freq === 'biweekly') return 'biweekly';
  if (freq === 'monthly') return 'monthly';
  return isRecurring ? 'weekly' : 'once';
}

/** is_recurring + recurrence_rule, as the rehearsal wizard saves them. */
export function recurrencePatch(r: Recurrence): { is_recurring: boolean; recurrence_rule: { frequency: string; interval: number } | null } {
  if (r === 'once') return { is_recurring: false, recurrence_rule: null };
  return {
    is_recurring: true,
    recurrence_rule: { frequency: r === 'biweekly' ? 'weekly' : r, interval: r === 'biweekly' ? 2 : 1 },
  };
}

const hhmm = (t?: string | null) => (t ? String(t).slice(0, 5) : '');

/* ─── "Event" card: title, type / repeat, date and times ─── */

export interface EventCardValues {
  title: string;
  eventType: string;
  recurrence: Recurrence;
  date: string;
  startTime: string;
  endTime: string;
  loadInTime: string;
  soundcheckTime: string;
  /** A repeating rehearsal's end (owner request Dec 15). */
  seriesEnd: SeriesEnd;
}

export function eventCardValues(ev: EditableEvent): EventCardValues {
  return {
    title: ev.title || '',
    eventType: (ev.eventType || '').toLowerCase(),
    recurrence: recurrenceOf(ev.is_recurring, ev.recurrence_rule),
    date: ev.date || '',
    // No start time yet: it stays empty (urgent 12-20 #73: opening on 20:00
    // saved 20:00 with any other edit, and 8 PM itself could not be saved).
    startTime: ev.timeSet === false ? '' : hhmm(ev.time),
    endTime: hhmm(ev.endTime),
    loadInTime: hhmm(ev.loadInTime),
    soundcheckTime: hhmm(ev.soundcheckTime),
    seriesEnd: readSeriesEnd(ev.recurrence_rule as Parameters<typeof readSeriesEnd>[0]),
  };
}

/**
 * `saved`: the event as opened. A rehearsal's rule changes only its
 * cadence: deleted dates (skip_dates) and other keys stay (Codex #297 B2).
 * Opened on a later date of the series (`seriesDate`), the series start is
 * not written unless the whole series moves (`moveScope` 'series'); switched
 * to "once", the event keeps the date on screen.
 */
export function eventCardPatch(
  kind: EditKind,
  v: EventCardValues,
  saved?: Partial<Pick<EditableEvent, 'recurrence_rule' | 'date' | 'seriesDate'>>,
  /** A new date for one date of a series: that date only, or the whole series. */
  moveScope?: 'date' | 'series',
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    title: v.title.trim(),
    event_date: v.date,
    start_time: v.startTime || null,
    end_time: v.endTime || null,
  };
  if (kind === 'rehearsal') {
    const r = recurrencePatch(v.recurrence);
    // One later date of a series that still repeats: the series start is
    // written only when the whole series moves on purpose (Codex #297 round 3).
    // Switched to "once", it keeps the date on screen.
    const start = occurrenceStart(saved, v.date, v.recurrence !== 'once', moveScope);
    if (start === null) delete base.event_date;
    else if (start !== undefined) base.event_date = start;
    const rule = mergeRecurrenceRule(saved?.recurrence_rule, r.recurrence_rule);
    // The end is written only when it changed, or when "after N times" has to
    // follow a new cadence; a title edit leaves a stored end alone.
    const savedRule = saved?.recurrence_rule as Parameters<typeof readSeriesEnd>[0];
    const endChanged = JSON.stringify(v.seriesEnd) !== JSON.stringify(readSeriesEnd(savedRule));
    const cadenceChanged = v.recurrence !== recurrenceOf(true, saved?.recurrence_rule);
    // "After N times" stores its last date too: a moved series start moves it (audit 12-17 #9).
    const savedStart = String(saved?.seriesDate || saved?.date || '').slice(0, 10);
    const startMoved = typeof base.event_date === 'string' && !!savedStart && base.event_date.slice(0, 10) !== savedStart;
    if (rule && v.seriesEnd && (endChanged || (v.seriesEnd.mode === 'after' && (cadenceChanged || startMoved)))) {
      const startYmd = String((typeof base.event_date === 'string' && base.event_date) || saved?.seriesDate || saved?.date || v.date).slice(0, 10);
      return { ...base, ...r, recurrence_rule: withSeriesEnd(rule as Parameters<typeof withSeriesEnd>[0], v.seriesEnd, startYmd) };
    }
    return { ...base, ...r, recurrence_rule: rule };
  }
  return {
    ...base,
    ...(v.eventType ? { event_type: v.eventType } : {}),
    load_in_time: v.loadInTime || null,
    soundcheck_time: v.soundcheckTime || null,
  };
}

/**
 * The series start to save when one later date of it (`saved.seriesDate`)
 * was edited and it still repeats: null (not written: the date was left
 * alone, or moved for this date only), the new start (the whole series), or
 * undefined (not such a date: save the date as is).
 *
 * The whole series: weekly moves by the same days; monthly takes its day of
 * the month from the new date, as many months back as that date is from the
 * start (#298's monthlyOccurrence), so a date shown clamped (Apr 30 of a
 * series on the 31st) moved to the 29th makes a series on the 29th, not on
 * the 30th (Claude #297 round 4).
 */
export function occurrenceStart(
  saved: { date?: string; seriesDate?: string; recurrence_rule?: unknown } | null | undefined,
  newDate: string,
  repeating: boolean,
  moveScope?: 'date' | 'series',
): string | null | undefined {
  if (!saved?.seriesDate || !saved.date || !repeating) return undefined;
  if (newDate !== saved.date && moveScope === 'series') {
    if (isMonthly(saved.recurrence_rule)) {
      // Anchored on the moved date's day, clamped in each month (Codex #297
      // r7 M1). The rule repeats its start's day, so a start month too short
      // for it (Feb 28 for the 31st) would keep the series on the 28th: the
      // series then starts at its first month that has the day, and the
      // clamped date before it leaves the series.
      const day = Number(newDate.slice(8, 10));
      const step = monthlyInterval(saved.recurrence_rule);
      for (let back = monthIndex(saved.date) - monthIndex(saved.seriesDate); back > 0; back -= step) {
        const start = monthlyOccurrence(newDate, -back);
        if (!start) return saved.seriesDate;
        if (Number(start.slice(8, 10)) === day) return start;
      }
      return newDate;
    }
    return shiftDay(saved.seriesDate, daysApart(saved.date, newDate));
  }
  return null;
}

const isMonthly = (rule: unknown): boolean => {
  const r = (rule && typeof rule === 'object' ? rule : {}) as { freq?: unknown; frequency?: unknown };
  return String(r.freq || r.frequency || '').toLowerCase() === 'monthly';
};
/** The rule's month step, as lib/recurrence reads it: 1-52, else 1. */
const monthlyInterval = (rule: unknown): number => {
  const n = Number((rule && typeof rule === 'object' ? (rule as { interval?: unknown }).interval : undefined));
  return Number.isInteger(n) && n >= 1 && n <= 52 ? n : 1;
};
/** Months since year 0 (YYYY-MM-DD). */
export const monthIndex = (ymd: string): number => Number(ymd.slice(0, 4)) * 12 + Number(ymd.slice(5, 7)) - 1;

const noonOf = (ymd: string) => {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
const daysApart = (a: string, b: string) => Math.round((noonOf(b).getTime() - noonOf(a).getTime()) / 86_400_000);
const shiftDay = (ymd: string, n: number) => {
  const t = noonOf(ymd);
  t.setDate(t.getDate() + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};

/* ─── "Venue" card ─── */

export interface VenueCardValues {
  venue: string;
  address: string;
  city: string;
  setting: string;
}

export function venueCardValues(kind: EditKind, ev: EditableEvent): VenueCardValues {
  return {
    venue: ev.venueName || '',
    // The gig form edits the street apart from the city (lib/eventAddress).
    address: kind === 'gig' ? addressWithoutCity(ev.venueAddress, ev.venueCity) : ev.venueAddress || '',
    city: ev.venueCity || '',
    setting: ev.indoorOutdoor || '',
  };
}

export function venueCardPatch(kind: EditKind, v: VenueCardValues): Record<string, unknown> {
  const venue = v.venue.trim() || null;
  if (kind === 'rehearsal') {
    // The rehearsal form has no city: the address is saved as typed.
    return { venue_name: venue, venue, venue_address: v.address.trim() || null };
  }
  const city = v.city.trim();
  const street = addressWithoutCity(v.address, city);
  const sameAsCity = !!city && street.toLocaleLowerCase() === city.toLocaleLowerCase();
  return {
    venue_name: venue,
    venue,
    venue_address: [sameAsCity ? '' : street, city].filter(Boolean).join(', ') || null,
    venue_city: city || null,
    indoor_outdoor: v.setting || null,
  };
}

/* ─── "Client" (a gig) / "Notes" (a rehearsal) card; what the band needs is in lib/forBand.ts ─── */

export interface NotesCardValues {
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  notes: string;
}

export function notesCardPatch(kind: EditKind, v: NotesCardValues): Record<string, unknown> {
  if (kind !== 'gig') return { notes: v.notes.trim() ? v.notes : null };
  const text = (x: string) => x.trim() || null;
  return { client_name: text(v.clientName), client_phone: text(v.clientPhone), client_email: text(v.clientEmail) };
}

/* ─── Money ─── */

export const amountOf = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The extra band fee isn't stored on its own: the gig fee is the musicians'
 * fees plus the extra, so it is what the saved fee has beyond them.
 */
export function extraFeeOf(price: unknown, memberFees: number[]): number {
  const extra = round2(amountOf(price) - memberFees.reduce((a, b) => a + (Number(b) || 0), 0));
  return extra > 0 ? extra : 0;
}

/**
 * events.fee and payment_status of a gig, as the Edit page saved them:
 * "Fee TBD" saves 0 and 'tbd'; leaving TBD sets 'pending'. A total of 0 is
 * saved as 0 (urgent 12-20 #71: it brought the old fee back).
 */
export function gigFeePatch(opts: {
  memberFees: number[];
  extra: number;
  tbd: boolean;
  wasTbd: boolean;
}): Record<string, unknown> {
  const total = round2(opts.memberFees.reduce((a, b) => a + (Number(b) || 0), 0) + (Number(opts.extra) || 0));
  const fee = opts.tbd ? 0 : total;
  return {
    fee,
    ...(opts.tbd ? { payment_status: 'tbd' } : opts.wasTbd ? { payment_status: 'pending' } : {}),
  };
}

/** Rehearsal studio cost: free is 0, paid is the total (split between who goes). */
export function costCardPatch(v: { paid: boolean; amount: string }): Record<string, unknown> {
  return { fee: v.paid ? amountOf(v.amount) : 0 };
}

/* ─── Comparing with what is saved ─── */

const norm = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

/** What the event has now for a column a card writes. */
export function savedValue(ev: EditableEvent, column: string): unknown {
  switch (column) {
    case 'title':
      return ev.title;
    case 'event_type':
      return (ev.eventType || '').toLowerCase();
    case 'event_date':
      return ev.seriesDate || ev.date;
    case 'start_time':
      return ev.timeSet === false ? '' : hhmm(ev.time);
    case 'end_time':
      return hhmm(ev.endTime);
    case 'load_in_time':
      return hhmm(ev.loadInTime);
    case 'soundcheck_time':
      return hhmm(ev.soundcheckTime);
    case 'venue_name':
    case 'venue':
      return ev.venueName;
    case 'venue_address':
      return ev.venueAddress;
    case 'venue_city':
      return ev.venueCity;
    case 'indoor_outdoor':
      return ev.indoorOutdoor;
    case 'client_name':
      return ev.clientName;
    case 'internal_notes':
      return ev.internalNotes;
    case 'notes':
      return ev.notes;
    case 'estimated_guests':
      return ev.guests ?? null;
    case 'performance_minutes':
      return ev.performanceMinutes ?? null;
    case 'not_needed':
      return ev.notNeeded ?? null;
    case 'set_count':
      return ev.setCount ?? null;
    case 'meal_included':
      return ev.mealIncluded ?? null;
    case 'meal_time':
      return hhmm(ev.mealTime);
    case 'meal_place':
      return ev.mealPlace ?? null;
    case 'arrival_notes':
      return ev.arrivalNotes ?? null;
    case 'on_site':
      return ev.onSite ?? null;
    case 'dress_code':
      return ev.dressCode ?? null;
    case 'client_phone':
      return ev.clientPhone ?? null;
    case 'client_email':
      return ev.clientEmail ?? null;
    case 'fee':
      return amountOf(ev.price);
    case 'payment_status':
      return ev.paymentStatus;
    case 'is_recurring':
      return !!ev.is_recurring;
    case 'recurrence_rule': {
      const r = recurrenceOf(ev.is_recurring, ev.recurrence_rule);
      return mergeRecurrenceRule(ev.recurrence_rule, recurrencePatch(r).recurrence_rule);
    }
    default:
      return undefined;
  }
}

/**
 * The card's update when something in it changed, else null (nothing to
 * write). Like the Edit page, a card that changed saves all its fields.
 */
export function changedPatch(ev: EditableEvent, patch: Record<string, unknown>): Record<string, unknown> | null {
  const changed = Object.entries(patch).some(([col, value]) => {
    const before = savedValue(ev, col);
    if (col === 'fee') return amountOf(value) !== before;
    if (col.endsWith('_time')) return hhmm(value as string) !== before;
    return norm(value) !== norm(before);
  });
  return changed ? patch : null;
}

/**
 * Only the columns of the card's update that differ from what is saved, or
 * null when none does. The "Title, date & times" card writes only these
 * (urgent 12-20 #73): a title edit never rewrites the times, so the server
 * (258) never asks the lineup again for a time nobody touched.
 */
export function changedColumns(ev: EditableEvent, patch: Record<string, unknown>): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  for (const [col, value] of Object.entries(patch)) {
    if (changedPatch(ev, { [col]: value })) out[col] = value;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * The saved columns as EventData fields: the overview shows a save at once,
 * before the events list reloads.
 */
export function eventDataPatch(patch: Record<string, unknown>, ev: EditableEvent): Partial<EditableEvent> {
  const out: Partial<EditableEvent> = {};
  const str = (v: unknown) => (v === null || v === undefined || v === '' ? undefined : String(v));
  for (const [col, value] of Object.entries(patch)) {
    switch (col) {
      case 'title':
        out.title = String(value ?? '');
        break;
      case 'event_type':
        out.eventType = str(value);
        break;
      case 'event_date':
        // The series start kept under one date of it: that date stays on screen.
        out.date = ev.seriesDate && value === ev.seriesDate ? ev.date : String(value ?? '');
        // The whole series moved: its new first date is the one on screen now.
        if (ev.seriesDate && value !== ev.seriesDate) out.seriesDate = undefined;
        break;
      case 'start_time':
        // No start time: the overview keeps saying so (urgent 12-20 #73).
        out.time = value ? String(value) : ev.time;
        out.timeSet = !!value;
        break;
      case 'end_time':
        out.endTime = str(value);
        break;
      case 'load_in_time':
        out.loadInTime = str(value);
        break;
      case 'soundcheck_time':
        out.soundcheckTime = str(value);
        break;
      case 'venue_name':
        out.venueName = str(value);
        break;
      case 'venue_address':
        out.venueAddress = str(value);
        break;
      case 'venue_city':
        out.venueCity = str(value);
        break;
      case 'indoor_outdoor':
        out.indoorOutdoor = str(value);
        break;
      case 'client_name':
        out.clientName = str(value);
        break;
      case 'internal_notes':
        out.internalNotes = str(value);
        break;
      case 'notes':
        out.notes = str(value);
        break;
      case 'estimated_guests':
        out.guests = value == null ? undefined : Number(value);
        break;
      case 'performance_minutes':
        out.performanceMinutes = value == null ? undefined : Number(value);
        break;
      case 'not_needed':
        out.notNeeded = Array.isArray(value) ? value.map(String) : undefined;
        break;
      case 'set_count':
        out.setCount = value == null ? undefined : Number(value);
        break;
      case 'meal_included':
        out.mealIncluded = typeof value === 'boolean' ? value : undefined;
        break;
      case 'meal_time':
        out.mealTime = str(value);
        break;
      case 'meal_place':
        out.mealPlace = str(value);
        break;
      case 'arrival_notes':
        out.arrivalNotes = str(value);
        break;
      case 'on_site':
        out.onSite = Array.isArray(value) ? value.map(String) : undefined;
        break;
      case 'dress_code':
        out.dressCode = str(value);
        break;
      case 'client_phone':
        out.clientPhone = str(value);
        break;
      case 'client_email':
        out.clientEmail = str(value);
        break;
      case 'fee':
        out.price = String(amountOf(value));
        break;
      case 'payment_status':
        out.paymentStatus = str(value);
        break;
      case 'is_recurring':
        out.is_recurring = !!value;
        break;
      case 'recurrence_rule':
        out.recurrence_rule = (value as EditableEvent['recurrence_rule']) ?? undefined;
        break;
    }
  }
  // The list shows the venue, else the city, else TBD (eventToEventItem).
  if ('venue_name' in patch || 'venue_city' in patch) {
    const name = 'venue_name' in patch ? out.venueName : ev.venueName;
    const city = 'venue_city' in patch ? out.venueCity : ev.venueCity;
    out.location = name || city || 'TBD';
  }
  return out;
}
