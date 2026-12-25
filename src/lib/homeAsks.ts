/**
 * The questions on Home's own rows right now. The pop-up at launch asks about
 * one unanswered invitation or poll: when Home already shows that question,
 * answers and all, the pop-up would only cover it.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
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
const listeners = new Set<() => void>();

const same = (a: HomeAsks | null, b: HomeAsks | null) =>
  a === b || (!!a && !!b && a.bandId === b.bandId && a.settled === b.settled && a.keys.size === b.keys.size && [...a.keys].every((k) => b.keys.has(k)));

/** null: Home is not on the screen. */
export function publishHomeAsks(next: HomeAsks | null): void {
  if (same(now, next)) return;
  now = next;
  listeners.forEach((l) => l());
}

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

/** What the rows shown on Home ask. */
export function askKeysOf(items: readonly TurnItem[]): Set<string> {
  const keys = new Set<string>();
  for (const i of items) {
    if (i.kind === 'rsvp') {
      keys.add(`event:${i.event.id}`);
      // One row stands for every night of a residency.
      if (i.event.seriesId) keys.add(`series:${i.event.seriesId}`);
    } else if (i.kind === 'hold') keys.add(`event:${i.eventId}`);
    else if (i.kind === 'vote' || i.kind === 'proposal') keys.add(`poll:${i.pollId}`);
  }
  return keys;
}

interface AskNotice {
  id: string;
  type: string;
  band_id?: string | null;
  data?: Record<string, unknown> | null;
}

const keysOfNotice = (n: AskNotice): string[] => [
  ...(n.data?.event_id ? [`event:${n.data.event_id}`] : []),
  ...(n.data?.series_id ? [`series:${n.data.series_id}`] : []),
  ...(n.data?.poll_id ? [`poll:${n.data.poll_id}`] : []),
];

export const isOnHome = (n: AskNotice, home: HomeAsks | null): boolean => !!home && keysOfNotice(n).some((k) => home.keys.has(k));

/** How long a question of this band may take to show on Home after its dates. */
export const HOME_ROW_MS = 3000;

/**
 * The launch question, sent the right way: `onHome` when Home's row asks it,
 * `onPopUp` when nothing on the screen does (another page, another band, a row
 * under "2 more"). While Home is still reading, it waits.
 */
export function useLaunchAsk<N extends AskNotice>(ask: N | null, onHome: (n: N) => void, onPopUp: (n: N) => void): void {
  const home = useHomeAsks();
  const here = isOnHome(ask ?? { id: '', type: '' }, home);
  const waits = !!ask && !here && !!home && !!home.bandId && notificationBandId(ask as never) === home.bandId;
  const settled = !!home?.settled;
  const go = useRef({ onHome, onPopUp });
  go.current = { onHome, onPopUp };
  useEffect(() => {
    if (!ask) return;
    if (here) {
      go.current.onHome(ask);
      return;
    }
    if (!waits) {
      go.current.onPopUp(ask);
      return;
    }
    if (!settled) return;
    const id = setTimeout(() => go.current.onPopUp(ask), HOME_ROW_MS);
    return () => clearTimeout(id);
  }, [ask, here, waits, settled]);
}
