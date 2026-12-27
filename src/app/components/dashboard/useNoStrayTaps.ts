import type React from 'react';
import { useCallback, useLayoutEffect, useRef } from 'react';

/** A tap this soon after a button changed was meant for the one before. */
export const STRAY_MS = 500;
/**
 * A row of buttons that change under the finger (a call takes the sound, the song ends, a tap lands): for STRAY_MS
 * after `now` changes no tap on the row counts, so the second tap of a double one never pauses or stops the band.
 */
export function useNoStrayTaps(now: string) {
  const changed = useRef({ now, at: -Infinity });
  useLayoutEffect(() => {
    if (changed.current.now !== now) changed.current = { now, at: performance.now() };
  }, [now]);
  return useCallback((e: React.MouseEvent) => {
    if (performance.now() - changed.current.at >= STRAY_MS) return;
    e.preventDefault();
    e.stopPropagation();
  }, []);
}
