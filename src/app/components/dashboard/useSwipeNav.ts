/**
 * Live v2 (plan L6): a clear horizontal swipe on the song body steps the
 * song, and the page-turner pedals do it in every live view. The decisions
 * are swipeNav.ts's; this only listens.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { classifySwipe, pedalStep, pedalTargetFree, restPedals, sheetOverLive, sidewaysRoom, type Step } from '@/lib/swipeNav';

/** A finger that starts on one of these is for it (a chord to tap is part of the song). */
const CONTROL = 'button:not([data-chord]):not([data-chord] *), a[href], input, select, textarea, [contenteditable="true"], [role="button"]:not([data-chord]), [role="slider"], [role="switch"], [role="tab"]';

export function useSwipeNav(ref: RefObject<HTMLElement | null>, enabled: boolean, onStep: (step: Step) => void) {
  const step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    // Sideways is ours: without this Android takes the finger for its own scrolling (pointercancel) and no swipe ever ends.
    const touch = el.style.touchAction;
    el.style.touchAction = 'pan-y pinch-zoom';
    const down = new Map<number, { x: number; y: number; t: number; stays: boolean }>();
    let multi = false;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      const on = e.target instanceof Element ? e.target : null;
      // Wider than the screen (a chart, pages made larger), it moves under the finger: the song stays.
      const stays = !!on?.closest(CONTROL) || !!sidewaysRoom(on, el);
      down.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp, stays });
      if (down.size > 1) multi = true;
    };
    const onUp = (e: PointerEvent) => {
      const start = down.get(e.pointerId);
      down.delete(e.pointerId);
      const wasMulti = multi;
      if (!down.size) multi = false;
      if (!start || start.stays) return;
      const result = classifySwipe({
        x0: start.x,
        y0: start.y,
        x1: e.clientX,
        y1: e.clientY,
        ms: e.timeStamp - start.t,
        width: window.innerWidth,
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

/** How long a pedal stays down to count as held: as long as a finger on Next (HoldButton). */
export const PEDAL_HOLD_MS = 700;

/** What a press does: done at once, or, given back as a function, only if the pedal is held. */
export type PedalPress = (step: Step) => void | (() => void);

/**
 * One press against its own hold: `down` for every keydown, `up` for its keyup. A held press is the pedal's key repeat or
 * 700 ms down. Once it acted, or while it waits, the same key's repeats do nothing more.
 */
export function pedalHolds() {
  let wait: { key: string; timer: number; act: () => void } | null = null;
  let spent: string | null = null;
  const fire = () => {
    if (!wait) return;
    const { key, timer, act } = wait;
    window.clearTimeout(timer);
    wait = null;
    spent = key;
    act();
  };
  const up = (key?: string) => {
    if (wait && (key === undefined || wait.key === key)) {
      window.clearTimeout(wait.timer);
      wait = null;
    }
    if (key === undefined || spent === key) spent = null;
  };
  const down = (e: KeyboardEvent, press: () => void | (() => void)) => {
    if (e.repeat && wait?.key === e.key) return fire();
    if (e.repeat && spent === e.key) return;
    up();
    const later = press();
    // A repeat of a press that did something else (a section back) never goes on to change the song by itself.
    if (later && !e.repeat) wait = { key: e.key, timer: window.setTimeout(fire, PEDAL_HOLD_MS), act: later };
  };
  return { down, up };
}

/** ← → and Page Up / Down step the song (not while typing, nor in a sheet on top). */
export function usePedals(enabled: boolean, onStep: PedalPress) {
  const step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    if (!enabled) return;
    const holds = pedalHolds();
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !pedalTargetFree(e.target)) return;
      const s = pedalStep(e);
      if (!s || sheetOverLive()) return;
      e.preventDefault();
      holds.down(e, () => step.current(s));
    };
    const onUp = (e: KeyboardEvent) => holds.up(e.key);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    return () => {
      holds.up();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
    };
  }, [enabled]);
}

/** While `on`, no pedal moves anything, on any screen (the count-in, picking a line for a note). */
export function usePedalsRest(on: boolean) {
  useEffect(() => (on ? restPedals() : undefined), [on]);
}
