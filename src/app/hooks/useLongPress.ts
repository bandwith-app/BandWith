import { useCallback, useEffect, useMemo, useRef } from 'react';
import { holdSelection } from '@/lib/holdSelection';

/**
 * Hold to act (Part U · U1.6: hold a chat message to reply; the swipe stays).
 * Fires once after `ms` without moving more than `slop` px. A tap, a scroll,
 * a swipe or a cancelled touch never fire it. The system long press
 * (`contextmenu`, e.g. Android WebView) is the same gesture: it fires it once
 * and holds the browser's own menu back. Off (`enabled: false`): no handlers.
 * While a finger is down nothing on the page can be selected (holdSelection.ts).
 */
export function useLongPress(
  onLong: () => void,
  { ms = 450, slop = 10, enabled = true }: { ms?: number; slop?: number; enabled?: boolean } = {},
) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const letGo = useRef<((now?: boolean) => void) | null>(null);
  const cb = useRef(onLong);
  cb.current = onLong;

  const clear = useCallback((now = false) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
    letGo.current?.(now);
    letGo.current = null;
  }, []);
  const end = useCallback(() => clear(), [clear]);

  useEffect(() => end, [end]);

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
        if (e.pointerType !== 'mouse') letGo.current = holdSelection(e.pointerId);
        timer.current = setTimeout(() => {
          timer.current = null;
          fire();
        }, ms);
      },
      onPointerMove: (e: React.PointerEvent) => {
        const s = start.current;
        // Once it has fired the finger is on the sheet: only its lift ends it.
        if (s && !fired.current && Math.hypot(e.clientX - s.x, e.clientY - s.y) > slop) clear(true);
      },
      onPointerUp: end,
      onPointerCancel: end,
      onPointerLeave: () => { if (!fired.current) end(); },
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        // Only the timer: the finger may still be down (Android's own hold comes first).
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        fire();
      },
    };
  }, [enabled, ms, slop, clear, end]);
}
