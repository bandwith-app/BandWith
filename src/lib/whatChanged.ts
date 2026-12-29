import type { InboxRow } from './inboxDuplicates';
import { notificationBandId } from './notificationRouting';
import { cantOn, type Nightly } from './oneNight';

/** A row of the bell's list, as the app has it. */
export interface ChangeRow extends InboxRow {
  created_at: string;
  band_id?: string | null;
}

/** The app's own data now: what a line is checked against. Undefined: gone, or not read. */
export interface Present {
  event: (eventId: string) => { title: string; date: string; time?: string | null; status?: string | null; setlistId?: string | null; over: boolean; currency?: string | null } | undefined;
  answer: (eventId: string, userId: string) => ({ name: string; status?: string | null; left?: boolean } & Nightly) | undefined;
  /** The reader's own fee and payout. */
  mine: (eventId: string) => { fee?: number; paid: boolean };
  /** Someone in the band now: their name. */
  member: (userId: string) => string | undefined;
}

export type ChangeKind = 'moved' | 'out' | 'in' | 'cancelled' | 'confirmed' | 'setlist' | 'fee' | 'paid' | 'joined';

/** One line of "What changed", worded from the present, never from the notice's own text. */
export interface Change<T extends ChangeRow = ChangeRow> {
  kind: ChangeKind;
  /** The bell's row: what a tap opens. */
  row: T;
  eventId?: string;
  title?: string;
  date?: string;
  time?: string | null;
  name?: string;
  /** `out` and `in`: only that night of a rehearsal that repeats (355). */
  night?: string;
  /** `out`: they left the band. */
  left?: boolean;
  amount?: number;
  /** The amount's, when the gig has one saved; none: the band's. */
  currency?: string | null;
}

/** What the page already shows, above the list, about the next date. */
export interface ChangesAbove {
  eventIds: readonly string[];
  kinds: readonly ChangeKind[];
  /** The date it shows: who can't on another night isn't said there. */
  night?: string;
}

const DAYS = 7;
export const CHANGES_SHOWN = 3;

const text = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const clock = (v: unknown): string => String(v ?? '').slice(0, 5);
const day = (v: unknown): string => String(v ?? '').slice(0, 10);
const lower = (v: unknown): string => String(v ?? '').toLowerCase();

/** The line for a notice, or null: not news, not checkable, or no longer so. */
function changeOf(row: ChangeRow, now: Present, today: string): Omit<Change, 'row'> | null {
  const d = row.data ?? {};
  if (row.type === 'member_joined') {
    const name = now.member(String(d.member_user_id ?? ''));
    return name ? { kind: 'joined', name } : null;
  }
  const eventId = text(d.event_id);
  const event = eventId ? now.event(eventId) : undefined;
  if (!eventId || !event) return null;
  // Payouts are made after the gig: still news then, and also for one that was cancelled.
  if (row.type === 'fee_changed' && d.kind === 'payout_sent') return now.mine(eventId).paid ? { kind: 'paid', eventId, title: event.title, date: day(event.date), time: event.time } : null;
  if (event.over) return null;
  const about = { eventId, title: event.title, date: day(event.date), time: event.time };
  // A repeating one is moved as a whole: its own date is the first, gone by; the notice has the next.
  // Without that one, a new day can't be told, a new time can.
  const moved = (next: unknown, dayChanged: boolean): Omit<Change, 'row'> | null => {
    const date = [about.date, day(next)].find((x) => x >= today);
    return date || !dayChanged ? { kind: 'moved', ...about, date } : null;
  };
  const cancelled = lower(event.status) === 'cancelled';
  if (row.type === 'event_cancelled') return cancelled ? { kind: 'cancelled', ...about } : null;
  if (cancelled) return null;

  switch (row.type) {
    case 'event_update': {
      // A question to answer (Your turn), or a change whose value the notice doesn't carry.
      if (d.kind === 'date_changed_declined' || !('day_now' in d) || !('time_now' in d)) return null;
      const same = day(d.day_now) === day(event.date) && clock(d.time_now) === clock(event.time);
      const changed = day(d.day_was) !== day(d.day_now) || clock(d.time_was) !== clock(d.time_now);
      return same && changed ? moved(d.day_next, day(d.day_was) !== day(d.day_now)) : null;
    }
    case 'event_invite': {
      // Someone who had answered is asked again instead of told (258, 298): moved, while it isn't back where it was.
      if (String(d.reask) !== 'true' || !('reask_day_was' in d) || !('reask_time_was' in d)) return null;
      const back = day(d.reask_day_was) === day(event.date) && clock(d.reask_time_was) === clock(event.time);
      return back ? null : moved(d.event_date, day(d.reask_day_was) !== day(event.date));
    }
    case 'event_confirmed':
    case 'member_dropped_out': {
      if (row.type === 'event_confirmed' && d.gig_confirmed) return lower(event.status) === 'confirmed' ? { kind: 'confirmed', ...about } : null;
      const who = now.answer(eventId, String(d.member_user_id ?? ''));
      const answer = row.type === 'member_dropped_out' ? 'declined' : 'confirmed';
      if (d.kind === 'one_night') {
        const night = day(d.occurrence_date);
        if (!who || night < today || lower(who.status) !== 'confirmed' || cantOn(who, night) !== (answer === 'declined')) return null;
        return { kind: answer === 'declined' ? 'out' : 'in', name: who.name, night, ...about };
      }
      return who && lower(who.status) === answer ? { kind: answer === 'declined' ? 'out' : 'in', name: who.name, ...(answer === 'declined' && who.left ? { left: true } : {}), ...about } : null;
    }
    case 'setlist_updated':
      return text(d.setlist_id) && d.setlist_id === event.setlistId ? { kind: 'setlist', ...about } : null;
    case 'fee_changed': {
      const mine = now.mine(eventId);
      return d.new_fee != null && mine.fee !== undefined && Number(d.new_fee) === mine.fee ? { kind: 'fee', amount: mine.fee, currency: event.currency, ...about } : null;
    }
    default:
      return null;
  }
}

/**
 * "What changed" on Home's right side: this band's latest news, newest first,
 * one line per event. It comes from the bell's own rows (already without what
 * this person may not see), so nothing more is asked of the server; a notice
 * says what was true when it was sent, so each is checked against the present
 * and left out when it no longer holds or can't be checked.
 */
export function whatChanged<T extends ChangeRow>(
  rows: readonly T[],
  { bandId, now, present, above }: { bandId: string | null | undefined; now: Date; present: Present; above?: ChangesAbove | null },
): Change<T>[] {
  if (!bandId) return [];
  const from = now.getTime() - DAYS * 86_400_000;
  const at = (r: ChangeRow) => Date.parse(r.created_at);
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const told = new Set<string>();
  const out: Change<T>[] = [];
  for (const row of rows.filter((r) => notificationBandId(r) === bandId && at(r) >= from).sort((a, b) => at(b) - at(a))) {
    const change = changeOf(row, present, today);
    if (!change) continue;
    // Said above already: the line before it may still be news.
    if (above && change.eventId && above.eventIds.includes(change.eventId) && above.kinds.includes(change.kind) && (!change.night || change.night === above.night)) continue;
    const about = change.eventId ?? `${change.kind}-${change.name}`;
    if (told.has(about)) continue;
    told.add(about);
    out.push({ ...change, row });
    if (out.length === CHANGES_SHOWN) break;
  }
  return out;
}
