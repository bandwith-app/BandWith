import React from 'react';

const THING = 'button,[role="button"],[role="tab"],a,input,textarea,select';
const thing = (e: React.SyntheticEvent) => (e.target as Element | null)?.closest?.(THING) ?? null;
/** After the finger is up, its click comes within this time. */
const CLICK_WAIT = 700;
/** The keys take this long to come up or go down. */
const MOVING = 300;

/**
 * While the phone's keys come up the page moves, and the click of a tap goes to
 * what is under the finger by then: a tap on Done wrote the chord E in the bar.
 * Here a click counts only on the thing the finger went down on, and the tools
 * over the keys wait until they stand still. A click with no finger or mouse
 * behind it (keyboard, screen reader) always counts.
 */
export function useSteadyTaps() {
  const down = React.useRef<{ on: Element | null; moving: boolean; timer?: number } | null>(null);
  const forget = () => {
    window.clearTimeout(down.current?.timer);
    down.current = null;
  };
  const moved = React.useRef(-MOVING);
  React.useEffect(() => {
    const move = () => (moved.current = performance.now());
    const views = [window, window.visualViewport];
    views.forEach((v) => v?.addEventListener('resize', move));
    return () => {
      forget();
      views.forEach((v) => v?.removeEventListener('resize', move));
    };
  }, []);
  return {
    onPointerDownCapture: (e: React.PointerEvent) => {
      forget();
      const moving = performance.now() - moved.current < MOVING && !!(e.target as Element).closest?.('[data-editor-foot]');
      down.current = { on: thing(e), moving };
    },
    onPointerCancelCapture: forget,
    onPointerUpCapture: () => {
      if (down.current) down.current.timer = window.setTimeout(forget, CLICK_WAIT);
    },
    onClickCapture: (e: React.MouseEvent) => {
      const from = down.current;
      forget();
      if (!from || !e.detail) return;
      const on = thing(e);
      if (!on || (on === from.on && !from.moving)) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
