/**
 * Show readiness (Figma "Phone · Next", "iPad · 03"): what is settled for a
 * gig and what is still to do. One function for the gig screen and Home, so
 * both show the same count.
 *
 * Only data the viewer may read goes in: the deposit is the band's money, so
 * admins pass it and members never do.
 */

import { coverOf, placeTaken, type CoverableMember } from './covers';
import { getLocale, type TranslateVars } from './i18n';
import { hasLeft } from './lineupAbsent';

type Translate = (source: string, vars?: TranslateVars) => string;

export type ReadinessKey = 'time' | 'venue' | 'setlist' | 'lyrics' | 'rider' | 'contract' | 'lineup' | 'tasks' | 'deposit';

export interface ReadinessItem {
  key: ReadinessKey;
  done: boolean;
  /** For lineup, setlist, lyrics and to-dos: how many of how many. */
  count?: { done: number; total: number };
  /** Lineup: who said no and has no sub, by name: their place is counted, and empty. */
  cannot?: string[];
  /** Lineup: who left the band, by name (lineupAbsent): their place is empty too. */
  left?: string[];
  /** Lineup: the subs booked, and whose place each one takes. They are in the count. */
  covers?: { sub: string; name: string }[];
  /** Rider: its version and where it stands. Contract: signed or not. */
  state?: 'none' | 'draft' | 'sent' | 'agreed' | 'changed' | 'changes' | 'unsigned' | 'signed';
  version?: number;
}

export interface ReadinessInput {
  /** The gig has a real start time (not a default). */
  timeSet: boolean;
  /** The gig has a venue (not "TBD"). */
  venueSet: boolean;
  /** Event members with their RSVP status. */
  lineup: (CoverableMember & { name?: string | null; left?: boolean; leftBand?: boolean })[];
  setlistSongs: number;
  /** Setlist songs with lyrics or a chord chart (only counted with a setlist). */
  lyricsCovered?: number;
  /**
   * The gig's rider (bw_event_rider, members may read it): null when there is
   * none yet. Leave it out where it isn't known (no band, older database).
   * Done once it is sent: a rider sent as a PDF can't tell whether the venue read it.
   */
  /** `answer`: what the venue said on the rider page (plan R8), on this version. */
  /** `changed`: the stage changed after the venue agreed (300): their "looks good" no longer holds. */
  rider?: { version: number; sent: boolean; answer?: 'ok' | 'changes' | null; changed?: boolean } | null;
  /** Admins only: the gig's contract, null when there is none. */
  contract?: { signed: boolean; state?: 'draft' | 'sent' | 'unsigned' | 'signed' } | null;
  tasks: { is_completed: boolean }[];
  /** Admins only. Counts only when a deposit is due. */
  deposit?: { amount: number; paid: boolean };
  /** What the admins said this gig doesn't need. Only counts while there is nothing there. */
  notNeeded?: readonly string[] | null;
}

/** Optional checks: a gig can go without them. Deposit and to-dos are only listed once there is one. */
export const OPTIONAL_KEYS: readonly ReadinessKey[] = ['rider', 'contract', 'setlist', 'lyrics'];

/** events.not_needed as a list of the checks known here. */
export const notNeededOf = (v: unknown): ReadinessKey[] => (Array.isArray(v) ? OPTIONAL_KEYS.filter((k) => v.includes(k)) : []);

type T = (key: string, vars?: Record<string, string | number>) => string;
/** The check's plain name, for what is left out. */
export const readinessName = (key: ReadinessKey, t: T): string =>
  key === 'rider' ? t('Rider & stage') : key === 'contract' ? t('Contract') : key === 'setlist' ? t('Setlist') : t('Lyrics & charts');
/** "2 not needed". */
export const leftOutCount = (count: number, t: T): string => (count === 1 ? t('1 not needed') : t('{count} not needed', { count }));
/** "Rider & stage, Contract". */
export const notNeededWords = (v: unknown, t: T): string => notNeededOf(v).map((k) => readinessName(k, t)).join(', ');

/**
 * Nothing made yet: only then can a check be "not needed" (what exists or was sent is never hidden).
 * Lyrics & charts can be left out while some songs have none: those are never asked for, the ones there stay.
 */
export const canSkip = (i: ReadinessItem): boolean =>
  !i.done && OPTIONAL_KEYS.includes(i.key) && (i.key === 'rider' || i.key === 'contract' ? i.state === 'none' : i.key === 'setlist' ? !i.count?.total : true);

export interface Readiness {
  items: ReadinessItem[];
  done: number;
  total: number;
  /** The first item still to do, or null when the gig is ready. */
  next: ReadinessItem | null;
  /** Not needed for this gig: left out of the list and the count. */
  skipped: ReadinessItem[];
  /** Both, in the list's order. */
  all: ReadinessItem[];
}

/**
 * Case 259: the stage changed after the venue agreed (the server's mark, 300),
 * it is not ticked again, and the venue has not answered since. The gig screen
 * and Home read it alike.
 */
export const stageChangedAfterAgreed = (
  stage: { saved: boolean; agreedResetAt: string | null; venueAgreed?: boolean },
  rider: { answer?: { at: string } | null } | null,
): boolean => {
  const answeredSince = !!rider?.answer && !!stage.agreedResetAt && Date.parse(rider.answer.at) > Date.parse(stage.agreedResetAt);
  return stage.saved && !!stage.agreedResetAt && !stage.venueAgreed && !answeredSince;
};

/** The readiness input of a gig's rider (bw_event_rider with the venue's answer), for the gig screen and Home alike. */
export const riderReadinessInput = (
  rider: { version: number; sentAt: string | null; answer?: { answer: 'ok' | 'changes' } | null } | null,
  changed = false,
): ReadinessInput['rider'] =>
  rider ? { version: rider.version, sent: !!rider.sentAt, answer: rider.answer?.answer ?? null, ...(changed ? { changed: true } : {}) } : null;

const NEXT_ORDER: ReadinessKey[] = ['time', 'venue', 'lineup', 'setlist', 'contract', 'deposit', 'rider', 'lyrics', 'tasks'];

/**
 * The places on the gig and how many have somebody: a yes, or a sub who plays for who can't. A "no" nobody
 * covers is an empty place, until a sub says yes or the member is taken off the lineup. The same count for
 * everyone and everywhere (the gig's page, its readiness, Home, the Calendar's row).
 */
export function lineupPlaces(lineup: ReadinessInput['lineup']): { done: number; total: number } {
  return { done: lineup.filter(placeTaken).length, total: lineup.length };
}

/** "3 of 5 in". One place taken is a singular in some languages (French counts none as one too). */
export const placesIn = (t: Translate, { done, total }: { done: number; total: number }): string =>
  t('{done} of {total} in', { done, total, ...((done === 1 || (done === 0 && getLocale() === 'fr')) && { context: 'one' }) });

export function computeReadiness(input: ReadinessInput): Readiness {
  const places = lineupPlaces(input.lineup);
  const covers = input.lineup.flatMap((m) => { const c = coverOf(m); return c ? [{ sub: c.name, name: m.name || '' }] : []; });
  const empty = input.lineup.filter((m) => (m.status || '').toLowerCase() === 'declined' && !coverOf(m));
  const left = empty.filter(hasLeft);
  const declined = empty.filter((m) => !hasLeft(m));
  const tasksDone = input.tasks.filter((task) => task.is_completed).length;

  // Time and venue show on the gig's header: they only count while missing.
  const every: ReadinessItem[] = [];
  if (!input.timeSet) every.push({ key: 'time', done: false });
  if (!input.venueSet) every.push({ key: 'venue', done: false });
  every.push({ key: 'setlist', done: input.setlistSongs > 0, count: { done: input.setlistSongs, total: input.setlistSongs } });
  if (input.setlistSongs > 0 && input.lyricsCovered !== undefined) {
    const covered = Math.min(input.lyricsCovered, input.setlistSongs);
    every.push({ key: 'lyrics', done: covered === input.setlistSongs, count: { done: covered, total: input.setlistSongs } });
  }
  if (input.rider !== undefined) {
    const r = input.rider;
    every.push({
      key: 'rider',
      // The venue asking for changes puts a sent rider back on the list.
      // A change after the venue agreed (259) puts it back on the list too.
      done: !r?.changed && (r?.answer === 'ok' || (!!r?.sent && r.answer !== 'changes')),
      state: !r ? 'none' : r.changed ? 'changed' : r.answer === 'ok' ? 'agreed' : r.answer === 'changes' ? 'changes' : r.sent ? 'sent' : 'draft',
      ...(r ? { version: r.version } : {}),
    });
  }
  if (input.contract !== undefined) {
    every.push({ key: 'contract', done: !!input.contract?.signed, state: !input.contract ? 'none' : input.contract.signed ? 'signed' : input.contract.state ?? 'unsigned' });
  }
  every.push({
    key: 'lineup',
    done: places.total > 0 && places.done === places.total,
    count: places,
    ...(covers.length ? { covers } : {}),
    ...(declined.length ? { cannot: declined.map((m) => m.name || '') } : {}),
    ...(left.length ? { left: left.map((m) => m.name || '') } : {}),
  });
  if (input.tasks.length > 0) {
    every.push({ key: 'tasks', done: tasksDone === input.tasks.length, count: { done: tasksDone, total: input.tasks.length } });
  }
  if (input.deposit && input.deposit.amount > 0) {
    every.push({ key: 'deposit', done: input.deposit.paid });
  }

  const isSkipped = (i: ReadinessItem) => !!input.notNeeded?.includes(i.key) && canSkip(i);
  const skipped = every.filter(isSkipped);
  const items = every.filter((i) => !isSkipped(i));

  const done = items.filter((i) => i.done).length;
  // Listed in the design's order; the next step goes by urgency.
  const next = NEXT_ORDER.map((k) => items.find((i) => i.key === k && !i.done)).find(Boolean) ?? null;
  return { items, done, total: items.length, next, skipped, all: every };
}
