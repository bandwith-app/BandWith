import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * A form that closes and hands over to another page (Dec 20 feedback 111):
 * `run` waits until the form is off the screen, called in the same handler
 * that closes it. On a slow phone a timer can fire while the form is still
 * mounted: its "unsaved changes" guard then took the move with it, and the
 * saved gig never came back.
 */
export function useHandOver<T>(run: (value: T) => void): (value: T) => void {
  const [next, setNext] = useState<{ value: T } | null>(null);
  const runRef = useRef(run);
  runRef.current = run;
  // Effects of what was taken off the screen are cleaned up before this one runs.
  useEffect(() => {
    if (next) runRef.current(next.value);
  }, [next]);
  return useCallback((value: T) => setNext({ value }), []);
}
