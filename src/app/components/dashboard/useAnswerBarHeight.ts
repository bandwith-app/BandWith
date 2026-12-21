import { useCallback, useRef } from 'react';

const VAR = '--bw-answer-bar-h';

/** The bars on screen, oldest first: from one gig to another, the old one leaves after the new one is there. */
const bars: HTMLElement[] = [];

const measure = () => {
  const root = document.documentElement.style;
  const top = bars[bars.length - 1];
  if (top) root.setProperty(VAR, `${Math.ceil(top.getBoundingClientRect().height)}px`);
  else root.removeProperty(VAR);
};

/**
 * The height of a gig's fixed answer bar as `--bw-answer-bar-h` while it is
 * on screen, so the app toast (an error stays until it is closed) sits above
 * it (12-20 feedback 271). The bar grows: a residency lists its dates, a
 * rehearsal has a caption, texts wrap. Returns the bar's ref.
 */
export function useAnswerBarHeight(): (el: HTMLElement | null) => void {
  const shown = useRef<{ el: HTMLElement; observer: ResizeObserver | null } | null>(null);
  return useCallback((el: HTMLElement | null) => {
    if (shown.current) {
      shown.current.observer?.disconnect();
      bars.splice(bars.indexOf(shown.current.el), 1);
      shown.current = null;
    }
    if (el) {
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
      observer?.observe(el);
      shown.current = { el, observer };
      bars.push(el);
    }
    measure();
  }, []);
}
