import { useLayoutEffect, useRef, useState } from 'react';
import { onFontsChanged } from '@/lib/fontsChanged';

/**
 * A top bar whose title has no room beside its buttons ("PRESUP…" on a small phone)
 * gives it a line of its own under them, whole, instead of cutting it. `row` goes on the
 * flex row, `text` on an inline span around the title's words inside its heading.
 */
export function useTitleBelow() {
  const row = useRef<HTMLDivElement | null>(null);
  const text = useRef<HTMLSpanElement | null>(null);
  const [below, setBelow] = useState(false);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const words = text.current;
      if (!words || !el.clientWidth) return;
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
      const others = Array.from(el.children).filter((c) => !c.contains(words) && c.getClientRects().length > 0);
      const taken = others.reduce((sum, c) => sum + (c as HTMLElement).offsetWidth + gap, 0);
      setBelow(taken + words.offsetWidth > el.clientWidth + 1);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (text.current) ro.observe(text.current);
    const stopFonts = onFontsChanged(measure);
    return () => {
      ro.disconnect();
      stopFonts();
    };
  });
  return { row, text, below };
}
