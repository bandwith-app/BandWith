import { useCallback, useRef } from 'react';

/** Heights of the bars on screen that hold an answer, the last one opened on top. */
const bars: { el: HTMLElement; height: number }[] = [];

function publish() {
  const root = document.documentElement;
  const top = bars[bars.length - 1];
  if (top) root.style.setProperty('--bw-answer-bar-h', `${Math.round(top.height)}px`);
  else root.style.removeProperty('--bw-answer-bar-h');
}

/**
 * Ref for a bar of answers pinned to the bottom of a page: while it is there, the app's
 * messages show above it (`--bw-answer-bar-h`, styles/index.css). Before, "Saved on this
 * phone" lay over "Change your answer" (Dec 20 feedback 115, 298).
 */
export function useToastClear(): (el: HTMLElement | null) => void {
  const stop = useRef<(() => void) | null>(null);
  return useCallback((el: HTMLElement | null) => {
    stop.current?.();
    stop.current = null;
    if (!el) return;
    const bar = { el, height: el.offsetHeight };
    bars.push(bar);
    publish();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            bar.height = el.offsetHeight;
            publish();
          })
        : null;
    ro?.observe(el);
    stop.current = () => {
      ro?.disconnect();
      bars.splice(bars.indexOf(bar), 1);
      publish();
    };
  }, []);
}
