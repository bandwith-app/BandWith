import { useEffect, useRef, type RefObject } from 'react';
import { useIsPresent } from 'motion/react';

/** A move the user made (a tab, a notification) that waits for the form's answer. */
export interface WaitingMove {
  proceed: () => void;
  cancel: () => void;
  /** Made while the form was being saved: no question unless the save fails. */
  afterSave?: boolean;
}

/**
 * A new gig or rehearsal being saved asks nothing: a move made meanwhile waits
 * (`afterSave`), goes on once the wizard closes, and gets the question only if
 * the save failed. Asked at once, the question left the screen with the wizard
 * and the tap was lost (#760). `useLeaveGuard` does the same with `busy`.
 */
export function useMoveAfterSave(saving: boolean, move: RefObject<WaitingMove | null>, ask: () => void): void {
  const present = useIsPresent();
  const askRef = useRef(ask);
  askRef.current = ask;
  const go = useRef(() => {
    const waiting = move.current;
    if (!waiting?.afterSave) return;
    move.current = null;
    waiting.proceed();
  });
  useEffect(() => {
    if (!move.current?.afterSave) return;
    if (!present) go.current();
    else if (!saving) {
      move.current.afterSave = false;
      askRef.current();
    }
  }, [present, saving, move]);
  // Closed with no fade: nothing is left to ask about either.
  useEffect(() => () => go.current(), []);
}
