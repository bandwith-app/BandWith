import { useEffect, useRef, type RefObject } from 'react';

/**
 * A page that opens beside another (tablet, computer, Duo book) isn't modal, so nothing traps the focus
 * in it; it still has to move there, for a keyboard or a screen reader, and back to what opened the page.
 * `beside` counts when the page opens: a Duo folded or unfolded meanwhile leaves the focus where it is, and
 * the opener still gets it back. `which` tells one page from the next when another takes its place.
 */
export function usePaneFocus(ref: RefObject<HTMLElement | null>, open: boolean, beside: boolean, which?: string | null) {
  const besideNow = useRef(beside);
  besideNow.current = beside;
  useEffect(() => {
    if (!open) return;
    const openedBeside = besideNow.current;
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    let el: HTMLElement | null = null;
    const id = window.requestAnimationFrame(() => {
      el = ref.current;
      if (!openedBeside) return;
      const at = document.activeElement;
      // Not away from a field the page put the focus in, nor from a sheet that opened over it.
      if (el && (!at || at === document.body || at === opener)) el.focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(id);
      // Over the list all along: its focus trap gives it back.
      if (!openedBeside && !besideNow.current) return;
      const at = document.activeElement;
      if (opener?.isConnected && (!at || at === document.body || el?.contains(at))) opener.focus({ preventScroll: true });
    };
  }, [ref, open, which]);
}
