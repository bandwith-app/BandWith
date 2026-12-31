/**
 * "For the band": what who plays needs to know about a gig (359, review of 2.0
 * points 5 and 6). Written in New gig, or on the gig's page with the same
 * fields; read by everyone in the lineup and by a sub on their link.
 *
 * One length, never two: `performance_minutes` (247) is all the sets together,
 * and the form shows what each one lasts.
 */
import { clockLabel } from '@/lib/clock';
import { durationLabel } from '@/lib/gigDuration';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** The four a new band finds; its own most used take their place. Stored in English, shown in the reader's language. */
export const DRESS_CODES = ['All black', 'Suits', 'Smart casual', 'Your own style'] as const;
/** events.on_site: what the app knows by name. Anything else is the band's own words. */
export const ON_SITE: readonly (readonly [key: string, label: string])[] = [
  ['pa', 'PA and monitors'],
  ['drums', 'Drum kit'],
  ['bass_amp', 'Bass amp'],
  ['guitar_amp', 'Guitar amp'],
  ['keyboard', 'Keyboard'],
  ['lights', 'Lights'],
];

/** The gig as the app holds it (EventData), only what this part reads. */
export interface ForBandGig {
  setCount?: number;
  performanceMinutes?: number;
  dressCode?: string;
  mealIncluded?: boolean;
  mealTime?: string;
  mealPlace?: string;
  arrivalNotes?: string;
  onSite?: string[];
  guests?: number;
  notes?: string;
}

/** The form's values. */
export interface ForBandValues {
  /** 0: not said. */
  sets: number;
  /** Minutes of each set (of the whole performance with no sets said). */
  minutes: string;
  dress: string;
  meal: '' | 'yes' | 'no';
  mealTime: string;
  mealPlace: string;
  arrival: string;
  onSite: string[];
  onSiteOther: string;
  guests: string;
  notes: string;
}

export const NO_FOR_BAND: ForBandValues = {
  sets: 0, minutes: '', dress: '', meal: '', mealTime: '', mealPlace: '', arrival: '', onSite: [], onSiteOther: '', guests: '', notes: '',
};

const known = (k: string) => ON_SITE.some(([key]) => key === k);
const plain = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());

export function forBandValues(g: ForBandGig): ForBandValues {
  const total = g.performanceMinutes;
  return {
    sets: g.setCount ?? 0,
    minutes: total ? String(Math.round(total / Math.max(g.setCount ?? 1, 1))) : '',
    dress: g.dressCode ?? '',
    meal: g.mealIncluded == null ? '' : g.mealIncluded ? 'yes' : 'no',
    mealTime: plain(g.mealTime).slice(0, 5),
    mealPlace: g.mealPlace ?? '',
    arrival: g.arrivalNotes ?? '',
    onSite: (g.onSite ?? []).filter(known),
    onSiteOther: (g.onSite ?? []).filter((k) => !known(k)).join(', '),
    guests: g.guests ? String(g.guests) : '',
    notes: g.notes ?? '',
  };
}

const wholeMinutes = (v: string): number => {
  const n = parseInt(v.trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
/** All the sets together; null: no length said. */
export const totalMinutes = (v: Pick<ForBandValues, 'sets' | 'minutes'>): number | null => wholeMinutes(v.minutes) * Math.max(v.sets, 1) || null;

/**
 * How many sets chosen. A length saved with no sets is the whole performance:
 * until somebody writes the minutes, choosing the sets divides it and never
 * makes it longer.
 */
export function pickSets(v: ForBandValues, sets: number, saved?: ForBandValues): ForBandValues {
  const whole = saved && saved.sets === 0 ? wholeMinutes(saved.minutes) : 0;
  const share = (n: number) => String(Math.round(whole / Math.max(n, 1)));
  return { ...v, sets, ...(whole && v.minutes === share(v.sets) ? { minutes: share(sets) } : {}) };
}

/** The columns the form writes. */
export function forBandRow(v: ForBandValues): Record<string, unknown> {
  const text = (x: string) => x.trim() || null;
  const there = [...ON_SITE.map(([k]) => k).filter((k) => v.onSite.includes(k)), ...(v.onSiteOther.trim() ? [v.onSiteOther.trim()] : [])];
  const fed = v.meal === 'yes';
  return {
    set_count: v.sets || null,
    performance_minutes: totalMinutes(v),
    dress_code: text(v.dress),
    meal_included: v.meal === '' ? null : fed,
    meal_time: fed ? v.mealTime || null : null,
    meal_place: fed ? text(v.mealPlace) : null,
    arrival_notes: text(v.arrival),
    on_site: there.length > 0 ? there : null,
    estimated_guests: wholeMinutes(v.guests) || null,
    notes: v.notes.trim() ? v.notes : null,
  };
}

/** The columns only this part writes (359), for a new gig. */
export const FOR_BAND_COLUMNS = ['set_count', 'meal_included', 'meal_time', 'meal_place', 'arrival_notes', 'on_site'] as const;

/** What New gig adds to the gig's row: its guests are in "Kind of gig". */
export function forBandNewRow(v: ForBandValues): Record<string, unknown> {
  const { estimated_guests: _guests, ...row } = forBandRow(v);
  return row;
}

/* ─── In words ─── */

/** "2 sets · 45 min each", "1 set · 1 h", "3 sets · 1 h 40 min in all", "1 h 30 min". */
export function setsWords(count: number | null | undefined, minutes: number | null | undefined, t: T): string {
  const total = Number(minutes) > 0 ? Number(minutes) : 0;
  const n = Number(count) > 0 ? Number(count) : 0;
  if (!n) return total ? durationLabel(total, t) : '';
  const sets = n === 1 ? t('{count} set', { count: n }) : t('{count} sets', { count: n });
  if (!total) return sets;
  if (n === 1) return `${sets} · ${durationLabel(total, t)}`;
  // Every set the same length, or only how long it is in all: never a number made up.
  return total % n === 0
    ? `${sets} · ${t('{length} each', { length: durationLabel(total / n, t) })}`
    : `${sets} · ${t('{length} in all', { length: durationLabel(total, t) })}`;
}

const sameWord = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
export const dressWords = (v: string | null | undefined, t: T): string => {
  const standard = DRESS_CODES.find((d) => sameWord(d, v ?? ''));
  return standard ? t(standard) : plain(v);
};

export function mealWords(included: boolean | null | undefined, time: string | null | undefined, place: string | null | undefined, t: T, clock: (v: string) => string = clockLabel): string {
  if (included == null) return '';
  if (!included) return t('Not included', { context: 'meal' });
  const at = time ? clock(time) || time.slice(0, 5) : '';
  return [at || (plain(place) ? '' : t('Included', { context: 'meal' })), plain(place)].filter(Boolean).join(' · ');
}

/** "Keyboard" is the instrument here, not the computer's. */
export const gearWord = (label: string, t: T): string => t(label, { context: 'gear' });
export const onSiteWords = (list: readonly string[] | null | undefined, t: T): string =>
  (list ?? []).map((k) => ON_SITE.find(([key]) => key === k)).map((x, i) => (x ? gearWord(x[1], t) : plain((list ?? [])[i]))).filter(Boolean).join(', ');

/** What the page shows, in the order a musician asks it; only what somebody wrote. */
export function forBandRows(g: ForBandGig, t: T, clock?: (v: string) => string): { key: string; label: string; value: string }[] {
  return [
    { key: 'play', label: t('On stage'), value: setsWords(g.setCount, g.performanceMinutes, t) },
    { key: 'dress', label: t('Dress code'), value: dressWords(g.dressCode, t) },
    { key: 'meal', label: t('Meal'), value: mealWords(g.mealIncluded, g.mealTime, g.mealPlace, t, clock) },
    { key: 'arrival', label: t('Parking and entrance'), value: plain(g.arrivalNotes) },
    { key: 'there', label: t('Already there'), value: onSiteWords(g.onSite, t) },
    { key: 'guests', label: t('Guests'), value: g.guests ? String(g.guests) : '' },
  ].filter((r) => r.value);
}

/** The same from a sub's request (bw_deputy_request_extras, 359). */
export interface SubForBand {
  set_count?: number;
  performance_minutes?: number;
  dress_code?: string;
  meal_included?: boolean;
  meal_time?: string;
  meal_place?: string;
  arrival_notes?: string;
  on_site?: string[];
}
export const subForBandRows = (b: SubForBand | null | undefined, t: T, clock?: (v: string) => string) =>
  b
    ? forBandRows({
        setCount: b.set_count, performanceMinutes: b.performance_minutes, dressCode: b.dress_code, mealIncluded: b.meal_included,
        mealTime: b.meal_time, mealPlace: b.meal_place, arrivalNotes: b.arrival_notes, onSite: b.on_site,
      }, t, clock)
    : [];

/** What the member's page keeps to say "Changed" (lib/gigSeen), as stored, not in words. */
export function forBandSeen(g: ForBandGig): Record<'sets' | 'dress' | 'meal' | 'arrival' | 'there', string> {
  return {
    sets: g.setCount ? `${g.setCount}/${g.performanceMinutes ?? ''}` : '',
    dress: plain(g.dressCode),
    meal: g.mealIncluded == null ? '' : JSON.stringify([g.mealIncluded, plain(g.mealTime).slice(0, 5), plain(g.mealPlace)]),
    arrival: plain(g.arrivalNotes),
    there: g.onSite?.length ? JSON.stringify(g.onSite) : '',
  };
}

/** One of them back in words; '' stays ''. */
export function forBandSeenWords(key: 'sets' | 'dress' | 'meal' | 'arrival' | 'there', v: string, t: T): string {
  if (!v) return '';
  if (key === 'sets') {
    const [n, min] = v.split('/').map(Number);
    return setsWords(n, min || null, t);
  }
  if (key === 'dress') return dressWords(v, t);
  if (key === 'meal') {
    const [included, time, place] = JSON.parse(v) as [boolean, string, string];
    return mealWords(included, time, place, t);
  }
  return key === 'there' ? onSiteWords(JSON.parse(v) as string[], t) : v;
}

/** New gig's folded row: what it holds, or what it is for. */
export function forBandSummary(v: ForBandValues, t: T): string {
  const row = forBandRow(v);
  const there = ((row.on_site as string[] | null) ?? []).length;
  return [
    setsWords(v.sets, totalMinutes(v), t),
    dressWords(v.dress, t),
    v.meal === 'yes' ? (v.mealTime ? t('Meal at {time}', { time: clockLabel(v.mealTime) || v.mealTime }) : t('Meal included')) : v.meal === 'no' ? t('No meal') : '',
    v.arrival.trim() ? t('Parking') : '',
    there > 0 ? t('Already there: {count}', { count: there }) : '',
    v.notes.trim() ? t('Notes') : '',
  ].filter(Boolean).join(' · ') || t('Sets, dress code, meal, parking');
}

/**
 * The four dress codes to tap: the band's own most used first (one written by
 * hand joins them from its second gig), then the standard ones. Always four.
 */
export function usualDressCodes(gigs: readonly { dressCode?: string; date?: string }[]): string[] {
  const uses = new Map<string, { word: string; times: number; last: string }>();
  for (const g of gigs) {
    const word = plain(g.dressCode);
    if (!word) continue;
    const key = word.toLocaleLowerCase();
    const was = uses.get(key);
    const newer = !was || (g.date ?? '') > was.last;
    uses.set(key, { word: DRESS_CODES.find((d) => sameWord(d, word)) ?? (newer ? word : was!.word), times: (was?.times ?? 0) + 1, last: newer ? g.date ?? '' : was!.last });
  }
  const often = [...uses.values()].filter((u) => u.times >= 2).sort((a, b) => b.times - a.times || b.last.localeCompare(a.last)).map((u) => u.word);
  return [...often, ...DRESS_CODES.filter((d) => !often.includes(d))].slice(0, 4);
}
