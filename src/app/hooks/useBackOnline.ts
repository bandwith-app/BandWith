import { useEffect, useRef } from 'react';

/** Reads again when the signal is back (the device's `online`, or the app's own: networkState SERVER_BACK), while `when`. */
export function useBackOnline(again: () => unknown, when: boolean): void {
  const ref = useRef(again);
  ref.current = again;
  useEffect(() => {
    if (!when) return;
    const run = () => void ref.current();
    window.addEventListener('online', run);
    return () => window.removeEventListener('online', run);
  }, [when]);
}
