import React, { useLayoutEffect, useRef } from 'react';

/**
 * A card that opens and becomes the page: the card says where it is as it is
 * tapped (`leaveCard`), the page it opens grows a sheet of the same color from
 * there to its own head (`CardGrow`), then lets it go. One element, only its
 * transform and opacity, under half a second. With reduced motion, or opened
 * from anywhere else, the page comes in as it always did.
 */
interface CardOrigin {
  id: string;
  top: number;
  left: number;
  width: number;
  height: number;
  at: number;
}
let left: CardOrigin | null = null;

export const leaveCard = (id: string | number | null | undefined, el: Element | null) => {
  if (id == null || !el) return;
  const r = el.getBoundingClientRect();
  left = { id: String(id), top: r.top, left: r.left, width: r.width, height: r.height, at: Date.now() };
};

/** The card this page was opened from, just now; null: another way in, or no movement wanted. */
export const cardLeft = (ids: (string | number | null | undefined)[]): CardOrigin | null => {
  if (!left || Date.now() - left.at > 1500 || !ids.some((id) => id != null && String(id) === left!.id)) return null;
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return left;
};

export const GROW_MS = 420;

export const CardGrow: React.FC<{ from: CardOrigin; color: string; head: React.RefObject<HTMLElement | null> }> = ({ from, color, head }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const h = head.current?.offsetHeight ?? 0;
    if (!el || !h || typeof el.animate !== 'function') return;
    el.style.height = `${h}px`;
    const start = `translate(${from.left}px, ${from.top}px) scale(${from.width / el.offsetWidth}, ${from.height / h})`;
    const grow = el.animate(
      [
        { transform: start, opacity: 1, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        { transform: 'none', opacity: 1, offset: 0.68 },
        { transform: 'none', opacity: 0 },
      ],
      { duration: GROW_MS, fill: 'forwards' },
    );
    return () => grow.cancel();
  }, [from, head]);
  return <div ref={ref} aria-hidden className="pointer-events-none fixed top-0 inset-x-0 z-[91] rounded-[24px]" style={{ height: 0, backgroundColor: color, transformOrigin: '0 0', opacity: 0 }} />;
};
