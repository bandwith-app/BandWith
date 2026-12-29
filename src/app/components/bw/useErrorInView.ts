import { useCallback, useRef } from 'react';

const ALERT = '[role="alert"]';
const elementOf = (n: Node): Element | null => (n instanceof Element ? n : n.parentElement);

/**
 * The ref of what scrolls above a fixed foot (walk 9 G3): an error that comes at its end was under the button that
 * was just tapped. One that comes, or whose words change, is brought in view; one there as it opened doesn't move
 * the page, nor does one that comes while typing (it is about that very field).
 */
export function useErrorInView(): (el: HTMLElement | null) => void {
  const stop = useRef<(() => void) | null>(null);
  return useCallback((el) => {
    stop.current?.();
    stop.current = null;
    if (!el || typeof MutationObserver === 'undefined') return;
    let typing = false;
    const typed = () => {
      typing = true;
      setTimeout(() => { typing = false; }, 0);
    };
    const watch = new MutationObserver((changes) => {
      if (typing) return;
      for (const c of changes) {
        const alert = elementOf(c.target)?.closest(ALERT)
          ?? [...c.addedNodes].map((n) => (n instanceof Element ? (n.matches(ALERT) ? n : n.querySelector(ALERT)) : null)).find(Boolean);
        if (alert && el.contains(alert)) return void alert.scrollIntoView?.({ block: 'nearest' });
      }
    });
    el.addEventListener('input', typed, true);
    watch.observe(el, { childList: true, subtree: true, characterData: true });
    stop.current = () => {
      watch.disconnect();
      el.removeEventListener('input', typed, true);
    };
  }, []);
}
