import React from 'react';
import { haptic } from '@/lib/haptics';
import { classifySwipe, EDGE_PX, lockDirection, sidewaysRoom, SWIPE_MIN_PX, SWIPE_MIN_SHARE } from '@/lib/swipeNav';

/**
 * Swipe between the songs of a setlist, by the rules of src/lib/swipeNav.ts,
 * with the page following the finger (--dx, --p, --dim; data-armed past the
 * threshold). Written to the DOM, not to state: the words don't render again
 * on every move.
 */
export function useSwipe(page: React.RefObject<HTMLElement | null>, o: { on: boolean; prev: boolean; next: boolean; go: (dir: 1 | -1) => void }) {
  const live = React.useRef(o); live.current = o;
  const st = React.useRef<{ id: number; x: number; y: number; at: number; drag: boolean; room: { left: number; right: number } | null } | null>(null), swiped = React.useRef(false);
  const width = () => page.current?.clientWidth || window.innerWidth;
  const need = () => Math.min(SWIPE_MIN_PX, width() * SWIPE_MIN_SHARE);
  const paint = (dx: number) => {
    const el = page.current; if (!el) return;
    const side = dx < 0 ? 'next' : dx > 0 ? 'prev' : '', has = side && live.current[side];
    const p = Math.min(1, Math.abs(dx) / need());
    el.style.setProperty('--dx', `${has ? dx * 0.6 : dx * 0.18}px`);
    el.style.setProperty('--p', String(p)); el.style.setProperty('--dim', String(has ? Math.min(1, p * 1.7) : p * 0.85));
    el.dataset.side = side; el.toggleAttribute('data-armed', !!has && p >= 1);
  };
  /** The one-time hint: the page leans and shows the arrow alone, the words stay full. */
  const lean = () => { const el = page.current; if (!el) return; el.toggleAttribute('data-settle', true); el.toggleAttribute('data-hint', true); el.dataset.side = 'next'; el.style.setProperty('--dx', '-38px'); };
  const rest = () => { const el = page.current; if (!el) return; el.toggleAttribute('data-settle', true); el.removeAttribute('data-hint'); paint(0); window.setTimeout(() => { if (el.hasAttribute('data-dragging') || el.hasAttribute('data-hint')) return; el.removeAttribute('data-settle'); el.removeAttribute('data-side'); }, 260); };
  const down = (e: React.PointerEvent) => {
    swiped.current = false;
    // A second finger: a pinch, not a swipe.
    if (!e.isPrimary) { if (st.current && !st.current.drag) st.current = null; return; }
    // The screen's edges belong to the system's own back gesture.
    // A mouse selects words; it has the buttons and the arrow keys.
    if (!live.current.on || e.pointerType === 'mouse' || e.button || e.clientX < EDGE_PX || e.clientX > window.innerWidth - EDGE_PX) return;
    st.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, drag: false, room: sidewaysRoom(e.target, e.currentTarget) };
  };
  const move = (e: React.PointerEvent) => {
    const s = st.current; if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    if (!s.drag) {
      const lock = lockDirection(dx, e.clientY - s.y);
      if (!lock) return;
      // Something there still scrolls that way.
      if (lock === 'y' || (s.room && (dx < 0 ? s.room.right : s.room.left) > 1)) { st.current = null; return; }
      s.drag = true; swiped.current = true;
      page.current?.removeAttribute('data-hint'); page.current?.removeAttribute('data-settle');
      e.currentTarget.setPointerCapture(e.pointerId); window.getSelection()?.removeAllRanges(); page.current?.toggleAttribute('data-dragging', true);
    }
    const was = page.current?.hasAttribute('data-armed');
    paint(dx);
    if (!was && page.current?.hasAttribute('data-armed')) haptic.selection();
  };
  const end = (e: React.PointerEvent, cancel = false) => {
    const s = st.current; if (!s || s.id !== e.pointerId) return;
    st.current = null; if (!s.drag) return;
    page.current?.removeAttribute('data-dragging');
    const dir = e.clientX < s.x ? 1 : -1;
    const flick = classifySwipe({ x0: s.x, y0: s.y, x1: e.clientX, y1: e.clientY, ms: e.timeStamp - s.at, width: window.innerWidth }) !== null;
    if (!cancel && live.current[dir === 1 ? 'next' : 'prev'] && (page.current?.hasAttribute('data-armed') || flick)) { paint(0); live.current.go(dir); } else rest();
  };
  return { paint, rest, lean, props: { onPointerDown: down, onPointerMove: move, onPointerUp: end, onPointerCancel: (e: React.PointerEvent) => end(e, true), onClickCapture: (e: React.MouseEvent) => { if (swiped.current) { swiped.current = false; e.stopPropagation(); e.preventDefault(); } } } };
}
