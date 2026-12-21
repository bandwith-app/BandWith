import { useCallback, useRef } from 'react';

const VAR = '--bw-answer-bar-h';

/** The bars on screen, oldest first: from one gig to another, the old one leaves after the new one is there. */
const bars: HTMLElement[] = [];

/** Also called once the page has slid in: a transform ending resizes nothing. */
export const measureAnswerBar = () => {
  const root = document.documentElement.style;
  const top = bars[bars.length - 1];
  if (top) root.setProperty(VAR, `${Math.ceil(window.innerHeight - top.getBoundingClientRect().top)}px`);
  else root.removeProperty(VAR);
};

/**
 * How far a gig's fixed answer bar reaches up from the window's bottom edge
 * (a tablet's menu lies under it), as `--bw-answer-bar-h` while it is on
 * screen, so the app toast (an error stays until it is closed) sits above it
 * (12-20 feedback 271). The bar grows: a residency lists its dates, a
 * rehearsal has a caption, texts wrap. Returns the bar's ref.
 */
export function useAnswerBarHeight(): (el: HTMLElement | null) => void {
  const shown = useRef<{ el: HTMLElement; observer: ResizeObserver | null } | null>(null);
  return useCallback((el: HTMLElement | null) => {
    if (shown.current) {
      shown.current.observer?.disconnect();
      bars.splice(bars.indexOf(shown.current.el), 1);
      shown.current = null;
      if (!bars.length) window.removeEventListener('resize', measureAnswerBar);
    }
    if (el) {
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measureAnswerBar);
      observer?.observe(el);
      // The page under it growing moves the bar down to the edge.
      if (el.parentElement) observer?.observe(el.parentElement);
      if (!bars.length) window.addEventListener('resize', measureAnswerBar);
      shown.current = { el, observer };
      bars.push(el);
    }
    measureAnswerBar();
  }, []);
}
