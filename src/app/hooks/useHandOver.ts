import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * A form that closes and hands over to another page (Dec 20 feedback 111):
 * `run` waits until the form is off the screen, called in the same handler
 * that closes it. On a slow phone a timer can fire while the form is still
 * mounted: its "unsaved changes" guard then took the move with it, and the
 * saved gig never came back.
 *
 * `where` tells what is open now: when that changed between the call and the
 * run, the user went somewhere else (a notification tapped, the form
 * discarded), and `run` never takes them back; `passed` runs instead.
 */
export function useHandOver<T>(run: (value: T) => void, where?: () => string, passed?: (value: T) => void): (value: T) => void {
  const [next, setNext] = useState<{ value: T; from?: string } | null>(null);
  const latest = useRef({ run, where, passed });
  latest.current = { run, where, passed };
  // Effects of what was taken off the screen are cleaned up before this one runs.
  useEffect(() => {
    if (!next) return;
    const now = latest.current;
    if (now.where?.() === next.from) now.run(next.value);
    else now.passed?.(next.value);
  }, [next]);
  return useCallback((value: T) => setNext({ value, from: latest.current.where?.() }), []);
}
