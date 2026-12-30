import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import { haptic } from '@/lib/haptics';
import { onStageChange, onStageNow } from '@/lib/onStage';
import { takeArrived } from '@/lib/quietLive';
import { t } from '@/lib/i18n';
import { onSheetsUp } from '@/lib/sheetsUp';
import { noteTrouble } from '@/lib/reviewMemory';

/** How long a toast with an action (Undo) stays. */
export const ACTION_TOAST_MS = 8000;

/** The app's bottom toast (AuthenticatedApp): one at a time, the last one set wins. */
export interface SaveToast {
  /** From showAppToast: what dismissAppToast closes. */
  id?: string;
  message: string;
  type: 'success' | 'error' | 'info';
  minimal?: boolean;
  action?: {
    label: string;
    onClick: () => void | Promise<void>;
  };
  /** A second thing to do, beside the first: "Add a note" next to Undo (walk C8). */
  more?: SaveToast['action'];
  duration?: number;
  /** Live's own answer to what was just done in it: shown over Live. Every other one waits for its end. */
  inLive?: boolean;
}

/** Up for less than this when a sheet opens: it came with the sheet, not before it. */
const WITH_SHEET_MS = 400;
const lifeOf = (toast: SaveToast) => toast.duration || (toast.type === 'error' ? Infinity : toast.action ? ACTION_TOAST_MS : 5000);

/** After a tap outside Live's page (the list beside it, a sheet), what answers it shows for this long. */
const ANSWERS_MS = 10_000;
const LIVE_PAGE = '.bw-stage, .bw-regia-full';
/** The most that wait for Live to end: the last ones, and every error. */
const WAITING_MAX = 5;
/** The queue with one more. The same error again is one, unless each has its own button (Try again). */
const withWaiting = (queue: SaveToast[], to: SaveToast): SaveToast[] => {
  if (to.type === 'success' && !to.action) return queue;
  const error = (w: SaveToast) => w.type === 'error';
  if (queue.includes(to)) return queue;
  const same = queue.findIndex((w) => error(w) && error(to) && !w.action && !to.action && w.message === to.message);
  if (same >= 0) return queue.map((w, i) => (i === same ? to : w)); // the last one's id closes it
  const next = [...queue, to];
  const oldest = next.length > WAITING_MAX ? next.findIndex((w) => !error(w)) : -1;
  return oldest < 0 ? next : next.filter((_, i) => i !== oldest);
};

/**
 * The toast on screen and its setter. A toast goes away by itself after its
 * time (`duration`, else 8 s with an action, 5 s without); a toast set as
 * the last one's time runs out keeps its own full time. Dec 20 feedback 271:
 * an error stays until the user closes it (or another toast replaces it),
 * unless it gives its own `duration`.
 *
 * Quiet Live: nothing covers Live. A toast that comes while it is open waits,
 * and shows once Live is closed, one after the other; "Saved" and the like
 * don't, they would be old news. The last one says how many notifications
 * arrived meanwhile (`onArrived` opens them).
 *
 * B7: a sheet that opens has the bottom of the screen: a message already up leaves (it lay over the sheet's rows).
 * An error, and one with a button (Undo) that still has time, are back when the sheet closes.
 */
export function useSaveToast(onArrived?: (chats: boolean) => void) {
  const [saveToast, setNow] = useState<SaveToast | null>(null);
  const waiting = useRef<SaveToast[]>([]);
  const outsideTap = useRef(-Infinity);
  const shownAt = useRef(0);
  const shown = useRef<SaveToast | null>(null);
  const aside = useRef<SaveToast | null>(null);
  // What a message that stepped aside for a sheet has left. It comes back as itself, never as a copy:
  // whoever set it takes it back by comparing (the answer's Undo), and it was said already (no second buzz).
  const resumed = useRef(new WeakMap<SaveToast, number>());
  const leftAt = useRef(0);
  const open = useRef(onArrived);
  open.current = onArrived;

  const setSaveToast = useCallback((next: SetStateAction<SaveToast | null>) => {
    // Closed by its id while a sheet is over the page; anything new takes its place.
    if (aside.current && (typeof next === 'function' ? next(aside.current) !== aside.current : !!next)) aside.current = null;
    // Set anew: its whole time again, and said again.
    if (next && typeof next !== 'function') resumed.current.delete(next);
    // Something failed today: the store's review card is not asked for (lib/reviewAsk).
    if (next && typeof next !== 'function' && next.type === 'error') noteTrouble();
    if (!onStageNow()) return setNow(next);
    // Closed or replaced by its id while it waits (an undo taken elsewhere).
    if (typeof next === 'function') waiting.current = waiting.current.filter((w) => next(w) === w);
    setNow((cur) => {
      const to = typeof next === 'function' ? next(cur) : next;
      if (!to || to === cur || to.inLive || performance.now() - outsideTap.current < ANSWERS_MS) return to;
      waiting.current = withWaiting(waiting.current, to);
      return cur;
    });
  }, []);

  /** The first that waited, only when nothing is on screen. It leaves the queue once it shows (below): none is lost. */
  const showWaiting = useCallback(() => setNow((cur) => cur ?? waiting.current[0] ?? null), []);
  useEffect(() => {
    const tap = (e: Event) => {
      if (onStageNow() && !(e.target as Element | null)?.closest?.(LIVE_PAGE)) outsideTap.current = performance.now();
    };
    let was = onStageNow();
    const change = () => {
      const now = onStageNow();
      if (now === was) return;
      was = now;
      if (now) {
        takeArrived(); // what came before Live was seen
        outsideTap.current = -Infinity;
        // One still up when Live opens waits like the others.
        setNow((cur) => {
          if (cur) waiting.current = withWaiting(waiting.current, cur);
          return null;
        });
        return;
      }
      const { count: n, chats } = takeArrived();
      if (n > 0)
        waiting.current.push({
          message: n === 1 ? t('1 notification arrived while you played') : t('{n} notifications arrived while you played', { n }),
          type: 'info',
          ...(open.current ? { action: { label: t('See'), onClick: () => open.current?.(chats) } } : {}),
        });
      showWaiting();
    };
    document.addEventListener('pointerdown', tap, true);
    const off = onStageChange(change);
    return () => {
      off();
      document.removeEventListener('pointerdown', tap, true);
    };
  }, [showWaiting]);
  useEffect(
    () =>
      onSheetsUp((up) => {
        if (up > 0) {
          // Taken now, not in the updater: that one can run long after (a slow device).
          const at = performance.now();
          setNow((cur) => {
            // One not on screen yet came with this sheet (the save's "Saved. 4 people told" and "Tell Noa").
            const age = cur === shown.current ? at - shownAt.current : 0;
            if (!cur || age < WITH_SHEET_MS) return cur;
            const left = (resumed.current.get(cur) ?? lifeOf(cur)) - age;
            if (cur.type === 'error' || (cur.action && left > 0)) {
              resumed.current.set(cur, left);
              aside.current = cur;
            }
            return null;
          });
          leftAt.current = performance.now();
          return;
        }
        const back = aside.current;
        aside.current = null;
        if (!back || onStageNow()) return;
        const left = (resumed.current.get(back) ?? Infinity) - (performance.now() - leftAt.current);
        if (left <= 0) return;
        resumed.current.set(back, left);
        setNow((cur) => cur ?? back);
      }),
    [],
  );
  // The next that waited, once the one shown is gone.
  useEffect(() => {
    if (saveToast) waiting.current = waiting.current.filter((w) => w !== saveToast);
    if (saveToast || onStageNow() || waiting.current.length === 0) return;
    const id = setTimeout(() => {
      if (!onStageNow()) showWaiting();
    }, 250);
    return () => clearTimeout(id);
  }, [saveToast, showWaiting]);
  useEffect(() => {
    if (!saveToast) return;
    shown.current = saveToast;
    shownAt.current = performance.now();
    const rest = resumed.current.get(saveToast);
    if (rest !== undefined) {
      // Said when it first came.
    } else if (saveToast.type === 'success') {
      haptic.confirm();
    } else if (saveToast.type === 'error') {
      haptic.delete();
    }
    if (saveToast.type === 'error' && !saveToast.duration) return;
    const duration = rest ?? (saveToast.duration || (saveToast.action ? ACTION_TOAST_MS : 5000));
    // Clears this toast only: one set meanwhile stays, even when this timer
    // fires after it is set but before this effect's cleanup runs.
    const own = saveToast;
    const timer = setTimeout(() => setSaveToast((current) => (current === own ? null : current)), duration);
    return () => clearTimeout(timer);
  }, [saveToast]);
  return [saveToast, setSaveToast] as const;
}
