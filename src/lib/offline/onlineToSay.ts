import { useEffect, useState } from 'react';

/**
 * Lost within this long of coming back in front of the app, "no signal" isn't believed yet: what the app reads again
 * then can hang (3.5 s, and 5 more for the question to the server: readDeadline.ts) on a phone that is just waking up.
 */
const JUST_BACK_MS = 10_000;
/** So long it has to last to be said: when the phone says so itself; and when only a request hung, the time to ask again. */
const LASTS_MS = 3_000;
const HUNG_LASTS_MS = 6_000;

// One time for everybody: the bar and Live's own line, opened a moment after, say the same.
let backAt = -Infinity;
let sayAt = -Infinity;
const inFront = () => document.visibilityState !== 'hidden';
const lasts = () => performance.now() + (navigator.onLine === false ? LASTS_MS : HUNG_LASTS_MS);
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!inFront()) {
      // Left again before it was sure: nothing is told behind other apps.
      if (performance.now() < sayAt) sayAt = Infinity;
      return;
    }
    backAt = performance.now();
    // Lost while away: counted from now.
    if (sayAt === Infinity) sayAt = lasts();
  });
}

/** In front again since a moment. */
export const justBack = (): boolean => {
  const since = performance.now() - backAt;
  return since >= 0 && since < JUST_BACK_MS;
};

/**
 * Whether to say there is no signal. A phone cuts an app's network while it is behind others, and gives it back a
 * moment after it is in front again: that is no news (Antonio's Samsung, 12-29: "Back online" each time, the phone
 * never off). Lost while the app was away, or just after it came back: said only if it lasts.
 */
export function useOnlineToSay(isOnline: boolean): boolean {
  const [was, setWas] = useState(isOnline);
  const [unsure, setUnsure] = useState(() => !isOnline && performance.now() < sayAt);
  let doubt = unsure;
  if (was !== isOnline) {
    sayAt = isOnline ? -Infinity : !inFront() ? Infinity : justBack() ? lasts() : -Infinity;
    setWas(isOnline);
    setUnsure((doubt = !isOnline && performance.now() < sayAt));
  }
  useEffect(() => {
    if (!unsure) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      clearTimeout(timer);
      if (sayAt !== Infinity) timer = setTimeout(() => setUnsure(false), Math.max(0, sayAt - performance.now()));
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [unsure]);
  return isOnline || doubt;
}
