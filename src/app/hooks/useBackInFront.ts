import { useEffect, useRef } from 'react';
import { onAppResume } from '@/lib/appResume';

/** Going back and forth between two apps does not read everything each time. One pace for what one row says. */
export const BACK_MS = 10_000;

/**
 * Runs `again` when the app comes back in front, for what another person may have changed meanwhile and no notice tells.
 * On a phone that is the app coming back (appStateChange), whether or not the page is given the focus; a computer's
 * window, never hidden, gets only the focus. Never twice within `everyMs`.
 */
export function useBackInFront(again: () => void, everyMs: number, enabled = true) {
  const run = useRef(again);
  run.current = again;
  const at = useRef(Date.now());
  useEffect(() => {
    if (!enabled) return;
    const back = () => {
      // A clock set back by hand counts as time gone by, never as "just read".
      if (document.hidden || Math.abs(Date.now() - at.current) < everyMs) return;
      at.current = Date.now();
      run.current();
    };
    window.addEventListener('focus', back);
    const off = onAppResume(back);
    return () => {
      window.removeEventListener('focus', back);
      off();
    };
  }, [everyMs, enabled]);
}
