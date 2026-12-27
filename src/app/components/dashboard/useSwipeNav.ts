/**
 * Live v2 (plan L6): a clear horizontal swipe on the song body steps the
 * song, and the page-turner pedals do it in every live view. The decisions
 * are swipeNav.ts's; this only listens.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { classifySwipe, pedalStep, pedalTargetFree, sidewaysRoom, type Step } from '@/lib/swipeNav';

export function useSwipeNav(ref: RefObject<HTMLElement | null>, enabled: boolean, onStep: (step: Step) => void) {
  const step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    // Sideways is ours: without this Android takes the finger for its own scrolling (pointercancel) and no swipe ever ends.
    const touch = el.style.touchAction;
    el.style.touchAction = 'pan-y';
    const down = new Map<number, { x: number; y: number; t: number; target: EventTarget | null }>();
    let multi = false;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      down.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp, target: e.target });
      if (down.size > 1) multi = true;
    };
    const onUp = (e: PointerEvent) => {
      const start = down.get(e.pointerId);
      down.delete(e.pointerId);
      const wasMulti = multi;
      if (!down.size) multi = false;
      if (!start) return;
      const result = classifySwipe({
        x0: start.x,
        y0: start.y,
        x1: e.clientX,
        y1: e.clientY,
        ms: e.timeStamp - start.t,
        width: window.innerWidth,
        scroller: sidewaysRoom(start.target, el),
        multi: wasMulti,
      });
      if (result) step.current(result);
    };
    const onCancel = (e: PointerEvent) => {
      down.delete(e.pointerId);
      if (!down.size) multi = false;
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    return () => {
      el.style.touchAction = touch;
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
    };
  }, [ref, enabled]);
}

/** ← → and Page Up / Down step the song (not while typing, nor in a sheet on top). */
export function usePedals(enabled: boolean, onStep: (step: Step) => void) {
  const step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !pedalTargetFree(e.target)) return;
      const s = pedalStep(e);
      if (!s) return;
      e.preventDefault();
      step.current(s);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
