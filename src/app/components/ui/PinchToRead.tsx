import React from 'react';
import { useLyricsSize } from './LyricsViewer';
import { scrollerOf } from '@/app/components/pages/PageSheet';
import { usePencilInHand } from '@/lib/songPage/pencilInHand';
import { usePinch } from '@/lib/songPage/usePinch';
import { watchSize } from '@/lib/watchSize';

/** What a larger or smaller size does where the song is read; none: the kept text size (A− / A+). */
export const PinchSizeContext = React.createContext<((d: 1 | -1) => void) | null>(null);
/** From one size to the next the letters grow by about this much. */
const STEP = 1.16;

/**
 * Two fingers on the words, or on a digital score: the same as A− and A+, so the lines still end at the edge, nothing
 * scrolls sideways and Follow goes on. The line under the fingers stays there. Put beside what it enlarges, in its box.
 * `late`: once the fingers are lifted (a score is engraved again at each size).
 */
export const PinchSize: React.FC<{ size: number; late?: boolean }> = ({ size, late = false }) => {
  const self = React.useRef<HTMLSpanElement>(null);
  const kept = useLyricsSize();
  const own = React.useContext(PinchSizeContext);
  // The pencil's own two fingers move the page.
  const inHand = usePencilInHand();
  const step = (d: 1 | -1) => (own ? own(d) : kept.step(d, size));
  const at = React.useRef(1);
  const line = React.useRef<{ el: Element; top: number } | null>(null);
  const left = React.useRef(0);
  const box = () => self.current?.parentElement;
  const hold = (x: number, y: number) => {
    const el = document.elementFromPoint?.(x, y)?.closest('[data-line], [data-lyric-section], svg');
    line.current = el && box()?.contains(el) ? { el, top: el.getBoundingClientRect().top } : null;
  };
  // A size nobody can change here (the editor's preview) stays.
  usePinch(box, !inHand && (!!own || size === kept.size), {
    start: () => {
      at.current = 1;
      left.current = 0;
      line.current = null;
    },
    move: ({ ratio, x, y, dy }) => {
      const scroller = scrollerOf(box() ?? null);
      if (scroller) scroller.scrollTop -= dy;
      if (late) {
        left.current = Math.round(Math.log(ratio) / Math.log(STEP));
        return;
      }
      const d = ratio >= at.current * STEP ? 1 : ratio <= at.current / STEP ? -1 : 0;
      if (!d) return;
      at.current *= d > 0 ? STEP : 1 / STEP;
      hold(x, y);
      step(d);
    },
    end: () => {
      if (late && left.current) next();
    },
  });
  /** One size at a time: the next one starts from what this one gave. */
  const next = () => {
    const d = left.current > 0 ? 1 : -1;
    left.current -= d;
    step(d);
  };
  React.useLayoutEffect(() => {
    const was = line.current;
    line.current = null;
    if (!was?.el.isConnected) return;
    const scroller = scrollerOf(box() ?? null);
    if (scroller) scroller.scrollTop += was.el.getBoundingClientRect().top - was.top;
  }, [size]);
  React.useEffect(() => {
    if (late && left.current) next();
  }, [size]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={self} hidden />;
};

const MOST = 3;
/** What Follow, the count-in and Practice light: that bar is brought into sight. */
const PLAYED = ['data-follow-now', 'data-count-first', 'data-practice-first'];
/** Moved by hand a moment ago: left where it is, as Follow does. */
const HANDS_OFF_MS = 4000;
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Two fingers on a chart. Its four bars a row can't have larger letters than the tightest one allows, so it grows whole
 * and goes sideways, as a page does. It is the same drawing seen larger: nothing in it is laid out again, so Fit, the
 * pencil and Follow go on as before; the bar being played is brought into sight sideways too.
 * `chart`: another one is seen at its own size.
 */
export const ChartZoom: React.FC<{ chart: unknown; children: React.ReactNode }> = ({ chart, children }) => {
  const side = React.useRef<HTMLDivElement>(null);
  const inner = React.useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = React.useState(1);
  const [tall, setTall] = React.useState(0);
  const now = React.useRef(zoom);
  now.current = zoom;
  const keep = React.useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const from = React.useRef(1);
  const touched = React.useRef(0);
  // By what is in it: the same chart read again (a sync) stays as it is seen.
  const what = React.useMemo(() => JSON.stringify(chart), [chart]);
  React.useEffect(() => setZoom(1), [what]);
  const large = zoom > 1;
  React.useLayoutEffect(() => (large ? watchSize(inner.current, () => setTall(inner.current?.offsetHeight ?? 0)) : undefined), [large]);

  usePinch(() => side.current, true, {
    start: () => {
      from.current = now.current;
    },
    move: ({ ratio, x, y, dx, dy }) => {
      const s = side.current;
      const i = inner.current;
      if (!s || !i) return;
      touched.current = Date.now();
      s.scrollLeft -= dx;
      const scroller = scrollerOf(s);
      if (scroller) scroller.scrollTop -= dy;
      const next = Math.max(1, Math.min(MOST, from.current * ratio));
      if (Math.abs(next - now.current) < 0.01) return;
      const r = i.getBoundingClientRect();
      keep.current = { x: r.width ? (x - r.left) / r.width : 0, y: r.height ? (y - r.top) / r.height : 0, cx: x, cy: y };
      now.current = next;
      setZoom(next);
    },
  });
  React.useLayoutEffect(() => {
    const k = keep.current;
    const s = side.current;
    const i = inner.current;
    if (!k || !s || !i) return;
    keep.current = null;
    // The point under the fingers stays under them.
    const r = i.getBoundingClientRect();
    s.scrollLeft += r.left + k.x * r.width - k.cx;
    const scroller = scrollerOf(s);
    const after = i.getBoundingClientRect();
    if (scroller) scroller.scrollTop += after.top + k.y * after.height - k.cy;
  }, [zoom, tall]);

  React.useEffect(() => {
    const s = side.current;
    const i = inner.current;
    if (!large || !s || !i || typeof MutationObserver === 'undefined') return;
    const show = () => {
      const bar = i.querySelector(PLAYED.map((a) => `[data-cell][${a}]`).join());
      if (!bar || Date.now() - touched.current < HANDS_OFF_MS) return;
      const [b, v] = [bar.getBoundingClientRect(), s.getBoundingClientRect()];
      if (b.left >= v.left - 1 && b.right <= v.right + 1) return;
      s.scrollTo?.({ left: s.scrollLeft + b.left - v.left - 8, behavior: calm() ? 'auto' : 'smooth' });
    };
    show();
    const seen = new MutationObserver(show);
    seen.observe(i, { subtree: true, attributes: true, attributeFilter: PLAYED });
    return () => seen.disconnect();
  }, [large]);

  return (
    <div
      ref={side}
      data-pinch-chart
      data-chart-zoom={large ? zoom : undefined}
      onPointerDown={() => (touched.current = Date.now())}
      className={large ? 'w-full scrollbar-hide' : 'w-full'}
      style={large ? { overflowX: 'auto', overflowY: 'hidden', overscrollBehaviorX: 'contain', height: tall ? tall * zoom : undefined } : undefined}
    >
      <div ref={inner} style={large ? { transform: `scale(${zoom})`, transformOrigin: '0 0' } : undefined}>
        {children}
      </div>
    </div>
  );
};
