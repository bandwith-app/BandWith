import { useEffect, type RefObject } from 'react';

/**
 * A page that opens beside another (tablet, computer, Duo book) isn't modal, so nothing traps the focus
 * in it; it still has to move there, for a keyboard or a screen reader, and back to what opened the page.
 */
export function usePaneFocus(ref: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    let el: HTMLElement | null = null;
    const id = window.requestAnimationFrame(() => {
      el = ref.current;
      const at = document.activeElement;
      // Not away from a field the page put the focus in, nor from a sheet that opened over it.
      if (el && (!at || at === document.body || at === opener)) el.focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(id);
      const at = document.activeElement;
      if (opener?.isConnected && (!at || at === document.body || el?.contains(at))) opener.focus({ preventScroll: true });
    };
  }, [ref, active]);
}
