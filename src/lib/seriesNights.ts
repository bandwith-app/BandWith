/**
 * A repeating rehearsal's nights that stay played (339's bw_keep_nights and its three triggers).
 *
 * A series has one answer per member, and it changes: everybody is asked again when its time changes,
 * someone says no from now on, it is called off to end it, a member leaves. At that moment the nights
 * their yes had counted are kept, with the day their present yes counts from. The member numbers are
 * those nights plus the ones since (lib/memberStats).
 *
 * The database does this by itself; the demo and the tests use this file. The same cases run on both:
 * supabase/tests/fixtures/kept-nights.json.
 */

import { daysOf, skippedDates } from '@/lib/recurrenceSkips';

/** Out of the band for now: no night counts. Sorts after every date. */
const NEVER = 'infinity';

export interface KeptNights {
  event_id: string;
  user_id: string;
  /** YYYY-MM-DD, in order. */
  nights: string[];
  /** The first day their present yes counts. */
  since: string;
}

type Series = {
  id?: string;
  event_date?: string | null;
  start_time?: string | null;
  is_recurring?: boolean | null;
  recurrence_rule?: unknown;
  event_type?: string | null;
  status?: string | null;
  created_at?: string | null;
};

/** A member and a rehearsal at one moment. */
export interface NightsState {
  user_id: string;
  event: Series;
  /** event_members.status; null: not in the lineup. */
  answer: string | null;
  band: 'in' | 'aside' | 'out';
  /** The day they joined, by the band's clock. */
  joined: string | null;
}

/** Now, by the band's clock. */
export interface NightsClock {
  at: number;
  day: string;
  /** HH:MM */
  time: string;
}

const lower = (v?: string | null) => (v ?? '').trim().toLowerCase();
const saysYes = (s: NightsState) => lower(s.answer) === 'confirmed';
const repeats = (e: Series) => !!e.is_recurring && lower(e.event_type) === 'rehearsal';
const calledOff = (e: Series) => ['cancelled', 'canceled'].includes(lower(e.status));
const later = (...days: (string | null | undefined)[]) => days.reduce<string>((a, b) => (b && b > a ? b : a), '');
const shift = (day: string, by: number) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
};

/** The rule without the nights taken out one by one: those change no other night. Keys in any order. */
const cadence = (rule: unknown) =>
  rule && typeof rule === 'object' ? JSON.stringify(Object.entries(rule).filter(([k]) => k !== 'skip_dates').sort(([a], [b]) => (a < b ? -1 : 1))) : 'none';
const shape = (e: Series) => JSON.stringify([e.event_date ?? null, (e.start_time ?? '').slice(0, 5), !!e.is_recurring, cadence(e.recurrence_rule), lower(e.event_type), calledOff(e)]);

/** The first day whose night hasn't started. Null: written less than a day ago, still being corrected. */
function openDay(e: Series, clock: NightsClock): string | null {
  const made = e.created_at ? Date.parse(e.created_at) : NaN;
  if (made > clock.at - 86_400_000) return null;
  const start = (e.start_time ?? '').slice(0, 5);
  return start && clock.time >= start ? shift(clock.day, 1) : clock.day;
}

/** What is kept once `was` has become `now`. */
export function nightsAfter(was: NightsState, now: NightsState, kept: KeptNights | null, clock: NightsClock): KeptNights | null {
  let k = kept;
  const key = { event_id: String(now.event.id ?? ''), user_id: now.user_id };
  const keep = (s: NightsState, since?: string) => {
    const day = openDay(s.event, clock);
    if (!day) return;
    const counting = repeats(s.event) && !calledOff(s.event);
    if (!counting && !k) return;
    const from = later(s.event.event_date, s.joined, k?.since);
    const nights = counting && from < day ? daysOf({ ...s.event, date: s.event.event_date }, from, shift(day, -1)) : [];
    k = { ...key, nights: [...new Set([...(k?.nights ?? []), ...nights])].sort(), since: later(k?.since, since ?? day) };
  };

  // The band, then the series, then the answer: the order the database's triggers run in.
  if (was.band === 'in' && now.band !== 'in') {
    if (saysYes(was) && repeats(was.event)) keep(was, now.band === 'aside' ? NEVER : undefined);
  } else if (was.band !== 'in' && now.band === 'in') {
    const day = openDay(now.event, clock);
    if (day && k?.since === NEVER) k = { ...k, since: day };
  } else if (was.band === 'in' && saysYes(was) && shape(was.event) !== shape(now.event)) {
    // Tonight's counts by the start it had; moved to one already past, it doesn't count.
    keep(was, later(openDay(was.event, clock), openDay(now.event, clock)));
  }
  const [from, to] = [lower(was.answer), lower(now.answer)];
  if (from === to || lower(now.event.event_type) !== 'rehearsal' || (!repeats(now.event) && !k)) return k;
  if (from === 'confirmed') {
    if (now.band === 'in') keep({ ...now, answer: was.answer });
    return k;
  }
  const day = openDay(now.event, clock);
  if (!day) return k;
  // A yes after a no counts from then, whatever was in between; a first one, however late, all the nights since they joined.
  if (from !== 'declined' && to !== 'declined' && !(k && to === 'confirmed')) return k;
  return { ...(k ?? { ...key, nights: [] }), since: !k || k.since === NEVER ? day : later(k.since, day) };
}

/** The kept nights to count in a period: not one taken out since, nor after the series' end. */
export function keptIn(kept: KeptNights, rule: unknown, from: string, to: string): string[] {
  const out = skippedDates(rule);
  const until = String((rule as { until?: unknown } | null | undefined)?.until ?? '').slice(0, 10);
  const end = /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : '9999';
  return kept.nights.filter((n) => n >= from && n <= to && !out.has(n) && n <= end);
}
