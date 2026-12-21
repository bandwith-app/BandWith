import { useCallback, useEffect, useRef } from 'react';

/**
 * 183: a screen opened over another (Pricing from the balance sheet's "Set up
 * payments") hands back when it closes, by X or Back, saved or not. `later`
 * keeps one callback; it runs once, the next time `open` is false. Anything
 * but a function (a click handler's event) is ignored. `cancel` drops it (the
 * screen closed to open something else).
 */
export function useAfterClose(open: boolean) {
  const after = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (open) return;
    const run = after.current;
    after.current = null;
    run?.();
  }, [open]);
  const later = useCallback((fn?: unknown) => {
    after.current = typeof fn === 'function' ? (fn as () => void) : null;
  }, []);
  const cancel = useCallback(() => {
    after.current = null;
  }, []);
  return { later, cancel };
}

const waysBack = new Map<string, (arg: unknown) => void>();

/**
 * What `useAfterClose` calls back on a page that may have been rebuilt since: a
 * gig from a notification over Pricing takes the first gig's page off screen,
 * and Back draws it anew. `key` names the page (its gig, its quote); the
 * returned function reaches whichever copy of it is on screen, or nothing.
 */
export function useWayBack(key: string, reopen: () => void): () => void;
export function useWayBack<T>(key: string, reopen: (arg: T) => void): (arg: T) => void;
export function useWayBack<T>(key: string, reopen: (arg: T) => void): (arg: T) => void {
  const latest = useRef(reopen);
  latest.current = reopen;
  useEffect(() => {
    const run = (arg: unknown) => latest.current(arg as T);
    waysBack.set(key, run);
    return () => {
      // A newer copy has taken the name: it stays.
      if (waysBack.get(key) === run) waysBack.delete(key);
    };
  }, [key]);
  return useCallback((arg: T) => waysBack.get(key)?.(arg), [key]);
}
