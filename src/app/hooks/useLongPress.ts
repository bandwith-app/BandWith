import { useCallback, useEffect, useMemo, useRef } from 'react';

/**
 * Hold to act (Part U · U1.6: hold a chat message to reply; the swipe stays).
 * Fires once after `ms` without moving more than `slop` px. A tap, a scroll,
 * a swipe or a cancelled touch never fire it. The system long press
 * (`contextmenu`, e.g. Android WebView) is the same gesture: it fires it once
 * and holds the browser's own menu back. Off (`enabled: false`): no handlers.
 */
export function useLongPress(
  onLong: () => void,
  { ms = 450, slop = 10, enabled = true }: { ms?: number; slop?: number; enabled?: boolean } = {},
) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cb = useRef(onLong);
  cb.current = onLong;

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  }, []);

  useEffect(() => clear, [clear]);

  return useMemo(() => {
    if (!enabled) return {};
    const fire = () => {
      if (fired.current) return;
      fired.current = true;
      cb.current();
    };
    return {
      onPointerDown: (e: React.PointerEvent) => {
        clear();
        fired.current = false;
        if (e.button !== undefined && e.button > 0) return;
        start.current = { x: e.clientX, y: e.clientY };
        timer.current = setTimeout(() => {
          timer.current = null;
          fire();
        }, ms);
      },
      onPointerMove: (e: React.PointerEvent) => {
        const s = start.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > slop) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onPointerLeave: clear,
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        clear();
        fire();
      },
    };
  }, [enabled, ms, slop, clear]);
}
