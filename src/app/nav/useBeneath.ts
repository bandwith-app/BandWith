import { useEffect, useRef, type MutableRefObject } from 'react';

/**
 * A page a hub opens by itself (a quote, the song suggestions) lies over the gig or chat
 * beside that hub. One opened after it (a notification) comes in front: the page waits
 * beneath, as it was, and shows again on Back.
 * `page`: which page is open (null: none). `frontKey`: the key of the detail on screen (`nav.top.detail?.key`).
 */
export function useBeneath(page: unknown, frontKey: number | null | undefined): boolean {
  const opened = useRef<{ page: unknown; over: number | null }>({ page: null, over: null });
  if (opened.current.page !== page) opened.current = { page, over: frontKey ?? null };
  return page != null && frontKey != null && frontKey !== opened.current.over;
}

/** `left`: how many times its page went off screen (its hub closed), so whoever returns knows it starts anew. */
export type PageInFrontRef<T> = MutableRefObject<T | false> & { left?: number; by?: object };

/** Keeps in `ref` the page drawn over the gig or chat beside its hub while it is what the user sees (else false). */
export function usePageInFront<T>(ref: PageInFrontRef<T> | undefined, shown: T | false): void {
  // One still fading out never clears what its successor (Back to the quote) already set.
  const me = useRef({}).current;
  useEffect(() => {
    if (!ref) return;
    ref.current = shown;
    ref.by = me;
    return () => {
      if (ref.by === me) ref.current = false;
    };
  }, [ref, shown, me]);
  useEffect(() => {
    if (!ref) return;
    return () => {
      ref.left = (ref.left ?? 0) + 1;
    };
  }, [ref]);
}
