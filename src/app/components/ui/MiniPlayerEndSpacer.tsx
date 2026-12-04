import React from 'react';

/**
 * The end of a page that scrolls under the mini player and finishes with bars pinned at its
 * bottom (a gig's "Next step" or RSVP bar): while the player is up, the page's last lines rest
 * 12 px above it, the bars staying where they are, under it (release gate 3, N4: a gig's
 * EVENT CHAT ended under the player). Its height follows the player's real size
 * (`--bw-mini-player-clear`, its error state included), less what already lies below the page's
 * end: the bars after it, and any room between the scroller and the window's bottom.
 * styles/index.css (.bw-player-end-spacer).
 */
export const MiniPlayerEndSpacer: React.FC<{ watch?: unknown }> = ({ watch }) => {
  const ref = React.useRef<HTMLDivElement | null>(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const after = () => {
      const out: HTMLElement[] = [];
      for (let n = el.nextElementSibling; n; n = n.nextElementSibling) if (n instanceof HTMLElement) out.push(n);
      return out;
    };
    const measure = () => {
      const bars = after().reduce((h, n) => h + n.offsetHeight, 0);
      // The box that scrolls (the page, or the Duo's Deck sheet in Laptop pose): what lies under it.
      let box: HTMLElement | null = el.parentElement;
      while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      const below = box ? Math.max(0, window.innerHeight - box.getBoundingClientRect().bottom) : 0;
      el.style.setProperty('--bw-end-below', `${Math.round(bars + below)}px`);
    };
    measure();
    // Only the bars after it: they never change with its height, so no ResizeObserver loop. Measured
    // on the next frame, once the bars' own change has laid out.
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(later) : null;
    after().forEach((n) => ro?.observe(n));
    window.addEventListener('resize', later);
    return () => {
      cancelAnimationFrame(frame);
      ro?.disconnect();
      window.removeEventListener('resize', later);
    };
  }, [watch]);
  return <div ref={ref} aria-hidden="true" className="bw-player-end-spacer shrink-0 pointer-events-none" />;
};
