import React from 'react';

/** Two fingers on what is read (or a trackpad's pinch): how much they opened since they came down, and where they are. */
export interface Pinch {
  ratio: number;
  x: number;
  y: number;
  /** How far both moved since the last time: the page goes with them. */
  dx: number;
  dy: number;
}
let fingers = 0;
/** Two fingers are on what is read: no finger resting among them is a hold ("Play from here", a note on this line). */
export const isPinching = () => fingers > 0;
/** Fingers resting or moving together aren't a pinch: they have to open or close by this much. */
const DEAD = 0.08;

/**
 * The app itself never grows under two fingers (index.html: inside the installed app its bars and buttons would go off
 * the screen), so what is read listens for them: pages and charts grow, words and scores get larger letters.
 */
export function usePinch(target: () => HTMLElement | null | undefined, on: boolean, says: { start: () => void; move: (p: Pinch) => void; end?: () => void }): void {
  const now = React.useRef(says);
  now.current = says;
  const find = React.useRef(target);
  find.current = target;
  React.useEffect(() => {
    const el = on ? find.current() : null;
    if (!el) return;
    let g: { d: number; x: number; y: number; open: number } | null = null;
    const two = (e: TouchEvent) => {
      const [a, b] = [e.touches[0], e.touches[1]];
      return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
    };
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      if (!g) fingers++;
      g = { ...two(e), open: 0 };
      e.preventDefault();
      now.current.start();
    };
    const move = (e: TouchEvent) => {
      if (!g || e.touches.length !== 2) return;
      e.preventDefault();
      const at = two(e);
      const r = at.d / g.d;
      // From where they really started to open: it doesn't jump past the dead part.
      if (!g.open && Math.abs(r - 1) > DEAD) g.open = r > 1 ? 1 + DEAD : 1 - DEAD;
      const ratio = g.open ? r / g.open : 1;
      const [dx, dy] = [at.x - g.x, at.y - g.y];
      g.x = at.x;
      g.y = at.y;
      now.current.move({ ratio, x: at.x, y: at.y, dx, dy });
    };
    const stop = () => {
      if (!g) return;
      g = null;
      fingers--;
      now.current.end?.();
    };
    let wheeled = 0;
    let turned = 1;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (!wheeled) {
        turned = 1;
        now.current.start();
      }
      window.clearTimeout(wheeled);
      wheeled = window.setTimeout(() => {
        wheeled = 0;
        now.current.end?.();
      }, 200);
      turned *= Math.exp(-e.deltaY / 100);
      now.current.move({ ratio: turned, x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
    };
    el.addEventListener('touchstart', start, { passive: false });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', stop);
    el.addEventListener('touchcancel', stop);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      if (g) fingers--;
      window.clearTimeout(wheeled);
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', stop);
      el.removeEventListener('touchcancel', stop);
      el.removeEventListener('wheel', wheel);
    };
  }, [on]);
}
