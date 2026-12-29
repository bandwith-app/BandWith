/**
 * U2.2 · The event page follows time: one primary button at the bottom that
 * changes with the date (plan §6g, designs a/08–10).
 *
 * - before the gig, admins: what is still missing ("Complete: setlist, rider"),
 *   opening the first of it;
 * - before the gig, members on it: their own to-dos, else "See songs" (never what only an admin can do);
 * - on the day, a rehearsal with no songs, whoever edits it: Pick songs;
 * - on the day: Live (the existing Stage / live-mode entry, same gesture);
 * - after the gig, admins: "Mark as sent" while musicians are still owed, then the client's payment.
 *
 * Pure, so the page and its tests agree on which button shows when.
 */
import type { Readiness, ReadinessKey } from '@/lib/readiness';

export type EventPhase = 'before' | 'day' | 'after';

export type EventPrimary =
  | { kind: 'complete'; missing: ReadinessKey[]; more: number; open: ReadinessKey }
  | { kind: 'live' }
  /** A rehearsal, until the band is together: its songs, to go over alone. */
  | { kind: 'practice' }
  /** Who plays it, on the day and still to arrive (lib/leaveBy dayButton): the way there. */
  | { kind: 'directions' }
  | { kind: 'pay'; amount: number; count: number }
  /** Played, nobody owed: the client has not paid yet. It is marked in Fee & payouts. */
  | { kind: 'clientPay' }
  /** Members, before the gig: what is theirs to do, or the songs to go over. */
  | { kind: 'todos'; count: number }
  | { kind: 'songs' }
  /** A rehearsal today with no songs, whoever picks them: that first, Live is the quiet button at the top. */
  | { kind: 'pickSongs' };

export interface EventPrimaryInput {
  /** isGigOver wins over the day: once the show has ended it is "after". */
  past: boolean;
  /** isLiveDay: the gig (or rehearsal) is today. */
  liveDay: boolean;
  /** The page can open Stage / live mode. */
  canStage: boolean;
  /** Its day, and the band isn't together yet, or not any more (a rehearsal, lib/leaveBy rehearsingNow). */
  apart?: boolean;
  /** A rehearsal with songs to go over. */
  practice?: boolean;
  isAdmin: boolean;
  /** A band gig (not a quote, a rehearsal or a personal gig). */
  bandGig: boolean;
  /** Shown once loaded; null while it is not. */
  readiness: Readiness | null;
  /** Readiness items the page can open. Items it can't open are not offered. */
  openable: ReadonlySet<ReadinessKey>;
  /** Confirmed musicians with a fee that is not paid yet. */
  owed: { fee: number }[];
  /** The fee is set, the client has not paid it, and this person can mark it. */
  clientOwes?: boolean;
  /** A member on the gig: their own open to-dos, and the songs of its setlist. */
  mine?: { todos: number; songs: number };
  /** An answer still to give: the answer bar takes the bottom instead. */
  answerPending: boolean;
  /** Tonight's gig or rehearsal has no songs, read, and this person can pick them. */
  pickSongs?: boolean;
}

/** How many missing items the button names before "+N". */
export const PRIMARY_MAX_ITEMS = 2;

export function eventPhase(past: boolean, liveDay: boolean): EventPhase {
  return past ? 'after' : liveDay ? 'day' : 'before';
}

export function eventPrimary(input: EventPrimaryInput): EventPrimary | null {
  if (input.answerPending) return null;
  const phase = eventPhase(input.past, input.liveDay);

  if (phase === 'day' && input.pickSongs) return { kind: 'pickSongs' };
  const practice: EventPrimary | null = input.practice ? { kind: 'practice' } : null;
  if (phase === 'day' && input.apart) return practice;
  if (phase === 'day') return input.canStage ? { kind: 'live' } : null;

  if (phase === 'after') {
    if (!input.isAdmin || !input.bandGig) return null;
    if (input.owed.length === 0) return input.clientOwes ? { kind: 'clientPay' } : null;
    return { kind: 'pay', amount: input.owed.reduce((s, m) => s + (Number(m.fee) || 0), 0), count: input.owed.length };
  }

  if (!input.isAdmin) {
    if (!input.bandGig || !input.mine) return practice;
    if (input.mine.todos > 0) return { kind: 'todos', count: input.mine.todos };
    return input.mine.songs > 0 ? { kind: 'songs' } : null;
  }
  if (!input.bandGig || !input.readiness) return practice;
  const missing = input.readiness.items.filter((i) => !i.done && input.openable.has(i.key)).map((i) => i.key);
  if (missing.length === 0) return null;
  // Tap opens the most urgent of them (readiness "next"): it is named first,
  // so the button does what its first word says.
  const next = input.readiness.next?.key;
  const open = next && missing.includes(next) ? next : missing[0];
  const named = [open, ...missing.filter((k) => k !== open)];
  return { kind: 'complete', missing: named.slice(0, PRIMARY_MAX_ITEMS), more: Math.max(0, named.length - PRIMARY_MAX_ITEMS), open };
}
