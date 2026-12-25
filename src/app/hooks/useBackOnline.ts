import { useEffect, useRef } from 'react';

/** The signal came back this recently while a read that had failed was still landing: asked again at once. */
const JUST_BACK_MS = 10_000;

/** Reads again when the signal is back (the device's `online`, or the app's own: networkState SERVER_BACK), while `when`. */
export function useBackOnline(again: () => unknown, when: boolean): void {
  const ref = useRef({ again, when });
  ref.current = { again, when };
  /** Back while nothing was missing yet: the read asked just before may still come home empty-handed. */
  const missed = useRef(0);
  useEffect(() => {
    const run = () => {
      if (ref.current.when) void ref.current.again();
      else missed.current = Date.now();
    };
    window.addEventListener('online', run);
    return () => window.removeEventListener('online', run);
  }, []);
  useEffect(() => {
    if (!when || Date.now() - missed.current > JUST_BACK_MS) return;
    missed.current = 0;
    void ref.current.again();
  }, [when]);
}
