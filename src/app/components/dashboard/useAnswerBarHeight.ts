import { useCallback, useRef } from 'react';

const VAR = '--bw-answer-bar-h';

/**
 * The height of a gig's fixed answer bar as `--bw-answer-bar-h` while it is
 * on screen, so the app toast (an error stays until it is closed) sits above
 * it (12-20 feedback 271). The bar grows: a residency lists its dates, a
 * rehearsal has a caption, texts wrap. Returns the bar's ref.
 */
export function useAnswerBarHeight(): (el: HTMLElement | null) => void {
  const observer = useRef<ResizeObserver | null>(null);
  return useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    const root = document.documentElement.style;
    if (!el) {
      root.removeProperty(VAR);
      return;
    }
    const measure = () => root.setProperty(VAR, `${Math.ceil(el.getBoundingClientRect().height)}px`);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    observer.current = new ResizeObserver(measure);
    observer.current.observe(el);
  }, []);
}
