/**
 * The questions on Home's own rows right now. Rule (2.0): no pop-up opens by
 * itself, at launch or later, for something that has a row on Home: it would
 * only cover it. That goes for a row under "2 more" too: Home counts it.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { notificationBandId } from '@/lib/notificationRouting';
import type { TurnItem } from '@/lib/yourTurn';

export interface HomeAsks {
  /** The band Home is showing; null for a solo musician. */
  bandId: string | null;
  /** Its dates have been read: a question of this band still missing is about to come, or isn't there. */
  settled: boolean;
  keys: ReadonlySet<string>;
}

let now: HomeAsks | null = null;
/** What Home said last: still its rows after the person has gone to another page (walk L6). */
let last: HomeAsks | null = null;
const listeners = new Set<() => void>();

const same = (a: HomeAsks | null, b: HomeAsks | null) =>
  a === b || (!!a && !!b && a.bandId === b.bandId && a.settled === b.settled && a.keys.size === b.keys.size && [...a.keys].every((k) => b.keys.has(k)));

/** null: Home is not on the screen. */
export function publishHomeAsks(next: HomeAsks | null): void {
  if (same(now, next)) return;
  now = next;
  if (next) last = next;
  listeners.forEach((l) => l());
}

// The questions were theirs: the next account's Home says its own.
export function forgetHomeAsks(): void {
  publishHomeAsks(null);
  last = null;
}
onDeviceAccountLeaves(forgetHomeAsks);
// The browser tests' way to "Home never listed it" (e2e/support/launchAsk.ts).
if (import.meta.env.DEV) (globalThis as { __bwForgetHomeAsks?: () => void }).__bwForgetHomeAsks = forgetHomeAsks;

export const homeAsks = (): HomeAsks | null => now;

export const useHomeAsks = (): HomeAsks | null =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    homeAsks,
    homeAsks,
  );

/** What Home's rows ask. */
export function askKeysOf(items: readonly TurnItem[]): Set<string> {
  const keys = new Set<string>();
  for (const i of items) {
    if (i.kind === 'rsvp') {
      keys.add(`event:${i.event.id}`);
      // One row stands for every night of a residency.
      if (i.event.seriesId) keys.add(`series:${i.event.seriesId}`);
    } else if (i.kind === 'hold') keys.add(`event:${i.eventId}`);
    else if (i.kind === 'vote' || i.kind === 'proposal') keys.add(`poll:${i.pollId}`);
    else if (i.kind === 'quote' && i.turn.step === 'gig') keys.add(`quote:${i.quoteId}`);
  }
  return keys;
}

interface AskNotice {
  id: string;
  type: string;
  band_id?: string | null;
  data?: Record<string, unknown> | null;
}

const keysOfNotice = (n: AskNotice): string[] => n.type === 'quote_accepted' ? (n.data?.quote_id ? [`quote:${n.data.quote_id}`] : []) : [
  ...(n.data?.event_id ? [`event:${n.data.event_id}`] : []),
  ...(n.data?.series_id ? [`series:${n.data.series_id}`] : []),
  ...(n.data?.poll_id ? [`poll:${n.data.poll_id}`] : []),
];

export const isOnHome = (n: AskNotice, home: HomeAsks | null): boolean => !!home && keysOfNotice(n).some((k) => home.keys.has(k));

/** How long a question of this band may take to show on Home after its dates. */
export const HOME_ROW_MS = 3000;

/** It may still get a row here: Home shows its band, or doesn't know its band yet (the bands are being read). */
const mayCome = (n: AskNotice, home: HomeAsks | null): boolean => !!home && (!home.bandId || notificationBandId(n as never) === home.bandId);

/**
 * The launch question, sent the right way: `onHome` when Home's row asks it,
 * `onPopUp` when nothing on the screen does. While Home is still reading, it waits.
 * A question asked for Home (found at the start, `homeOnly`; or arrived while Home was on screen) pops up
 * on Home only (walk 2-L3): the person who went elsewhere at once is asked when they are back.
 */
export function useLaunchAsk<N extends AskNotice>(ask: N | null, onHome: (n: N) => void, onPopUp: (n: N) => void, where?: { onScreen: boolean; homeOnly?: boolean }): void {
  const home = useHomeAsks();
  // Where the person was when it came.
  const came = useRef<{ id: string; home: boolean } | null>(null);
  if (ask && came.current?.id !== ask.id) came.current = { id: ask.id, home: !!where?.onScreen };
  const bound = !!where && (where.homeOnly ?? !!came.current?.home);
  const away = bound && !where.onScreen;
  // Gone from Home: what it listed still counts; left before it had read, it is waited for.
  const rows = home ?? last;
  const here = isOnHome(ask ?? { id: '', type: '' }, rows);
  // Another band's question has its row too (2.0), with the band's name. Asked for Home, its word is waited for.
  const waits = !!ask && !here && ((bound && !home?.settled) || (!!rows && keysOfNotice(ask).length > 0 && !(rows.settled && !home)));
  const settled = !!home?.settled;
  const go = useRef({ onHome, onPopUp });
  go.current = { onHome, onPopUp };
  useEffect(() => {
    if (!ask) return;
    if (here) {
      go.current.onHome(ask);
      return;
    }
    if (away) return;
    if (!waits) {
      go.current.onPopUp(ask);
      return;
    }
    if (!settled) return;
    const id = setTimeout(() => go.current.onPopUp(ask), keysOfNotice(ask).length > 0 ? HOME_ROW_MS : 0);
    return () => clearTimeout(id);
  }, [ask, here, waits, settled, away]);
}

/**
 * News with a card of its own (an accepted quote): what is
 * left for the card once Home's rows are known. `onHome` gets the ones a row
 * already shows, so their card doesn't come later on another page either.
 */
export function useOffHome<N extends AskNotice>(items: readonly N[], onHome: (ids: string[]) => void): N[] {
  const home = useHomeAsks();
  // Which band's Home has had its time to show its rows.
  const [waited, setWaited] = useState<string | null | undefined>(undefined);
  const settled = !!home?.settled;
  const bandId = home?.bandId;
  useEffect(() => {
    if (!settled) return;
    const id = setTimeout(() => setWaited(bandId), HOME_ROW_MS);
    return () => clearTimeout(id);
  }, [settled, bandId]);
  const go = useRef(onHome);
  go.current = onHome;
  const here = items.filter((n) => isOnHome(n, home)).map((n) => n.id).join('|');
  useEffect(() => {
    if (here) go.current(here.split('|'));
  }, [here]);
  return useMemo(
    () => items.filter((n) => !isOnHome(n, home) && !(keysOfNotice(n).length > 0 && mayCome(n, home) && waited !== home?.bandId)),
    [items, home, waited],
  );
}
