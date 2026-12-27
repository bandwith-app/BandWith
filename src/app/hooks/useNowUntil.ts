import { useEffect, useState } from 'react';
import { useBackInFront } from './useBackInFront';

/**
 * The time a page goes by: one for all that is on it, so two parts never read two clocks. Read again when `next` says
 * something changes by itself (no tick meanwhile), and when the app comes back in front, where a phone's timer slept.
 */
export function useNowUntil(next: (now: Date) => Date): Date {
  const [now, setNow] = useState(() => new Date());
  const at = next(now).getTime();
  useEffect(() => {
    // A timer may ring a moment early: never a time before the one it was set for.
    const id = setTimeout(() => setNow(new Date(Math.max(+new Date(), at))), Math.max(0, at - +new Date()));
    return () => clearTimeout(id);
  }, [at, now]);
  useBackInFront(() => setNow(new Date()), 0);
  return now;
}
