import { useCallback, useEffect, useRef } from 'react';

/**
 * 183: a screen opened over another (Pricing from the balance sheet's "Set up
 * payments") hands back when it closes, by X or Back, saved or not. `later`
 * keeps one callback; it runs once, the next time `open` is false. Anything
 * but a function (a click handler's event) is ignored. `cancel` drops it (the
 * screen closed to open something else).
 */
export function useAfterClose(open: boolean) {
  const after = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (open) return;
    const run = after.current;
    after.current = null;
    run?.();
  }, [open]);
  const later = useCallback((fn?: unknown) => {
    after.current = typeof fn === 'function' ? (fn as () => void) : null;
  }, []);
  const cancel = useCallback(() => {
    after.current = null;
  }, []);
  return { later, cancel };
}
