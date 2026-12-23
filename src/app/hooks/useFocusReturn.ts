import { useEffect, useRef } from 'react';

/** A press that opened nothing by then (Try again) is not what is closed later. Long: a gig can be slow to open on a weak signal. */
const OPENS_WITHIN_MS = 15_000;
/** A button that is leaving (the Duo rail's Back) holds the focus until it is gone. */
const LEAVING_MS = 400;

/**
 * Home's right side goes out of reach under what it opened (`inert` or
 * hidden, which drops the focus). When that closes, the focus goes back to
 * the row that opened it; not when the person has moved it somewhere else, or
 * tapped something else before it opened.
 */
export function useFocusReturn(host: HTMLElement | null, covered: boolean) {
  const opener = useRef<{ el: HTMLElement; at: number } | null>(null);

  useEffect(() => {
    if (!host) return;
    const remember = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>('button, a[href], [tabindex]');
      opener.current = el && el !== host ? { el, at: Date.now() } : null;
    };
    // The rows are drawn there by HomeView (a portal): the element's own event, before React's.
    host.addEventListener('click', remember, true);
    return () => {
      host.removeEventListener('click', remember, true);
      opener.current = null;
    };
  }, [host]);

  // Tapped somewhere else while the section is in front: whatever opens now, the row didn't open it.
  useEffect(() => {
    if (!host || covered) return;
    const forget = (e: MouseEvent) => {
      if (!host.contains(e.target as Node | null)) opener.current = null;
    };
    document.addEventListener('click', forget, true);
    return () => document.removeEventListener('click', forget, true);
  }, [host, covered]);

  useEffect(() => {
    if (!host) return;
    if (covered) {
      if (opener.current && Date.now() - opener.current.at > OPENS_WITHIN_MS) opener.current = null;
      return;
    }
    const back = opener.current?.el;
    // On the first run, and when nothing here opened it.
    if (!back) return;
    let timer = 0;
    const put = (last: boolean) => {
      const now = document.activeElement;
      if (!now || now === document.body || now.closest('.bw-pane-detail, .bw-event-detail')) {
        opener.current = null;
        (back.isConnected ? back : host).focus({ preventScroll: true });
      } else if (!last) timer = window.setTimeout(() => put(true), LEAVING_MS);
      else opener.current = null;
    };
    put(false);
    return () => window.clearTimeout(timer);
  }, [covered, host]);
}
