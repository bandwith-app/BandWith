import { useEffect, useRef, type MutableRefObject } from 'react';

/**
 * A page a hub opens by itself (a quote, the song suggestions) lies over the gig or chat
 * beside that hub. One opened after it (a notification) comes in front: the page waits
 * beneath, as it was, and shows again on Back.
 * `page`: which page is open (null: none). `frontKey`: the key of the detail on screen (`nav.top.detail?.key`;
 * a later one is higher). `asked`: the request that opens the page, with `over`, the last key handed out when it
 * was made: a page can open well after (its list still loading), and a gig tapped meanwhile stays in front of it.
 * Each request counts for one page; without one, the page opens over what is on screen.
 */
export function useBeneath(page: unknown, frontKey: number | null | undefined, asked?: { over?: number }): boolean {
  const opened = useRef<{ page: unknown; over: number; asked?: { over?: number } }>({ page: null, over: 0 });
  if (opened.current.page !== page) {
    const was = opened.current;
    const late = asked !== was.asked ? asked?.over : undefined;
    // Never lower than the page it takes the place of: an editor opened by hand meanwhile stays in front.
    const over = late === undefined ? frontKey ?? 0 : was.page == null ? late : Math.max(late, was.over);
    opened.current = { page, over, asked };
  }
  return page != null && frontKey != null && frontKey > opened.current.over;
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
