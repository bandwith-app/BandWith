import { useEffect, useRef } from 'react';

/**
 * A notification never closes or covers Live by itself (12-21): while Live is
 * open it always asks "Leave Live?", also with nothing running. The menu and
 * Exit don't: they ask only while something runs for the band
 * (useUnsavedGuard in StageMode, through runGuarded).
 */
type Ask = (proceed: () => void, stay: () => void) => void;
let open: Ask | null = null;

/** StageMode's side: `ask` shows the question, or runs `proceed` when Live is already closing. */
export function useLiveAsk(ask: Ask): void {
  const ref = useRef(ask);
  ref.current = ask;
  useEffect(() => {
    const mine: Ask = (proceed, stay) => ref.current(proceed, stay);
    open = mine;
    return () => {
      if (open === mine) open = null;
    };
  }, []);
}

/** Runs `proceed` now, or once the user leaves Live; staying drops it (and runs `stay`). */
export function askToLeaveLive(proceed: () => void, stay: () => void = () => {}): void {
  if (open) open(proceed, stay);
  else proceed();
}
