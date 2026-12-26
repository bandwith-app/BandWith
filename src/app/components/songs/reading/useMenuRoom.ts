import React from 'react';

/**
 * The bottom menu lies over the words: while it is out the page has as much room under its
 * end, so the last line can be read above it. Put away, the room goes too, but never under
 * who is reading the end: then it stays until the page is scrolled up.
 */
export function useMenuRoom(root: React.RefObject<HTMLElement | null>, body: React.RefObject<HTMLElement | null>, over: boolean, away: boolean) {
  const room = React.useRef<HTMLDivElement | null>(null);
  React.useLayoutEffect(() => {
    const el = room.current;
    const page = body.current;
    if (!el || !page) return;
    if (!over) {
      el.style.height = '';
      return;
    }
    if (away) {
      const drop = () => {
        const free = page.scrollHeight - el.offsetHeight >= page.scrollTop + page.clientHeight;
        if (free) el.style.height = '';
        return free;
      };
      if (drop()) return;
      const on = () => {
        if (drop()) page.removeEventListener('scroll', on);
      };
      page.addEventListener('scroll', on, { passive: true });
      return () => page.removeEventListener('scroll', on);
    }
    const menu = root.current?.querySelector<HTMLElement>('[data-menu="bottom"]');
    if (!menu) return;
    const see = () => {
      el.style.height = `${Math.max(0, menu.offsetHeight + 12 - (parseFloat(getComputedStyle(page).paddingBottom) || 0))}px`;
    };
    see();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(see);
    ro.observe(menu);
    return () => ro.disconnect();
  }, [root, body, over, away]);
  return room;
}

/**
 * The menu over the head is taller with a long name on a small phone. The head under it has the
 * same height, so the first line is in sight and opening the menu still moves nothing.
 */
export function useHeadRoom(root: React.RefObject<HTMLElement | null>, over: boolean) {
  React.useLayoutEffect(() => {
    const r = root.current;
    const head = over ? r?.querySelector<HTMLElement>('[data-menu="top"] > header') : null;
    if (!r || !head) return;
    const see = () => r.style.setProperty('--head-h', `${head.offsetHeight}px`);
    see();
    const drop = () => r.style.removeProperty('--head-h');
    if (typeof ResizeObserver === 'undefined') return () => void drop();
    const ro = new ResizeObserver(see);
    ro.observe(head);
    return () => {
      ro.disconnect();
      drop();
    };
  }, [root, over]);
}
