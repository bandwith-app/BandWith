import React, { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/app/components/ui/utils';
import { onFontsChanged } from '@/lib/fontsChanged';
import { watchSize } from '@/lib/watchSize';
import { tryStyles } from '@/lib/tryStyles';
import { useLargeText, useTextScale } from '@/lib/textScale';
import { ownSizeFirst } from '@/lib/wholeWords';

/**
 * Fit tiers — the type steps a long name walks down before it is clamped.
 * Each step is a Figma variant (Components › Fit Text), so the app and the
 * file always show the same size for the same text.
 */
export const FIT = {
  /** Band name in the app header (single line). */
  header: [36, 30, 24, 20],
  /** Event hero title (Event detail). */
  display: [36, 30, 24],
  /** Stage mode title. */
  stage: [44, 36, 28],
  /** Stage mode title while a song is open in one pane. */
  stageCompact: [28, 24, 20],
  /** Live's song strip title (phones, the closed Duo). */
  strip: [20, 18, 16, 14],
  /** Section / list titles set in H1. */
  h1: [32, 26, 22],
} as const;

const NO_STEPS: readonly { size: number; lines: number }[] = [];

type Tag = 'h1' | 'h2' | 'h3' | 'p' | 'span' | 'div';

export interface FitTextProps extends Omit<React.HTMLAttributes<HTMLElement>, 'children'> {
  as?: Tag;
  text: string;
  /** Font sizes in px, largest first. */
  sizes: readonly number[];
  /** Lines allowed before the next step down; the last step clamps here. */
  maxLines?: number;
  /**
   * Steps after `sizes`, each with its own lines: a name too long for one line at any size goes on
   * two smaller ones, between its words, instead of being cut ("VELVET…" in iPad's narrow column).
   */
  thenLines?: readonly { size: number; lines: number }[];
  /** The step in use, for a header that scales it. */
  onStep?: (step: { size: number; lines: number }) => void;
  /**
   * Wrap between words only: a step fits when its longest word fits on a line
   * (12-14: "SEPTEMBE / R" counted as two fitting lines on the closed Duo). A word
   * breaks only at the last step, when nothing else fits.
   */
  wholeWords?: boolean;
  /** When clamped, a tap shows the whole text (detail screens). */
  /** A wrapped text takes only the width of its longest line. */
  hug?: boolean;
  expandable?: boolean;
}

/**
 * Text that steps down through `sizes` until it fits in `maxLines`, then
 * clamps with an ellipsis. Measures the real rendered text (font, width,
 * language) instead of guessing from the character count. The full text is
 * always in the DOM, so screen readers read all of it.
 */
export const FitText: React.FC<FitTextProps> = ({
  as: Tag = 'span',
  text,
  sizes,
  maxLines = 2,
  thenLines = NO_STEPS,
  onStep,
  wholeWords = false,
  expandable = false,
  hug = false,
  className,
  style,
  onClick,
  ...rest
}) => {
  const large = useLargeText();
  const scale = useTextScale();
  /** With the phone's larger text: the size it has without, as seen, when no step fits (at 130% a title went from 44 to 36). */
  const [least, setLeast] = useState<number | null>(null);
  const ref = useRef<HTMLElement | null>(null);
  const [tier, setTier] = useState(0);
  const [clamped, setClamped] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const steps = [...sizes.map((size) => ({ size, lines: maxLines })), ...thenLines];
  const key = steps.map((s) => `${s.size}/${s.lines}`).join(',');

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let lastWidth = -1;

    /** Once wrapped, only as wide as its longest line: what stands beside it stays next to the words. */
    const close = () => {
      if (!hug) return;
      el.style.width = '';
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = [...(range.getClientRects?.() ?? [])];
      const box = el.getBoundingClientRect();
      if (lines.length < 2 || !box.width) return;
      const widest = Math.max(...lines.map((r) => r.right)) - box.left;
      el.style.width = `${Math.ceil(widest / (box.width / el.offsetWidth))}px`;
    };

    const fit = () => {
      if (hug) el.style.width = '';
      const width = el.clientWidth;
      if (width === 0 || width === lastWidth) return close();
      lastWidth = width;
      let chosen = steps.length - 1;
      let fits = false;
      let floor: number | null = null;
      ownSizeFirst(el);
      tryStyles(el, () => {
        el.style.display = 'block';
        el.style.webkitLineClamp = 'unset';
        el.style.overflow = 'visible';
        el.style.whiteSpace = 'normal';
        if (wholeWords) el.style.overflowWrap = 'normal';
        /** The first step that fits, each size divided by `by`; -1: none. */
        const first = (by: number) => steps.findIndex(({ size, lines: most }, i) => {
          el.style.fontSize = `${size / by}px`;
          if (most > 1 && i >= sizes.length) el.style.overflowWrap = 'normal';
          const lh = parseFloat(getComputedStyle(el).lineHeight) || size;
          return Math.round(el.scrollHeight / lh) <= most && el.scrollWidth <= el.clientWidth + 1;
        });
        const i = first(1);
        fits = i >= 0;
        if (fits) chosen = i;
        if (!large) return;
        const normal = first(scale);
        const size = steps[normal < 0 ? steps.length - 1 : normal].size / scale;
        if (size > steps[chosen].size) floor = size;
      });
      setLeast(floor);
      setTier(chosen);
      setClamped(!fits);
      // After the size chosen is drawn.
      if (hug) requestAnimationFrame(close);
    };

    setExpanded(false);
    const stop = watchSize(el, fit);
    // Its own width is held: the room it has is its parent's.
    const stopRoom = hug && el.parentElement ? watchSize(el.parentElement, () => { lastWidth = -1; fit(); }) : null;
    const again = () => {
      lastWidth = -1;
      fit();
    };
    const stopFonts = onFontsChanged(again);
    // A text as wide as its own words keeps that width when the window grows: the size is asked for again.
    window.addEventListener('resize', again);
    return () => {
      window.removeEventListener('resize', again);
      stopFonts();
      stop();
      stopRoom?.();
    };
  }, [text, key, maxLines, wholeWords, large, scale, hug]);

  const at = steps[Math.min(tier, steps.length - 1)];
  const step = least === null ? at : { ...at, size: least };
  const onStepRef = useRef(onStep);
  onStepRef.current = onStep;
  useLayoutEffect(() => {
    onStepRef.current?.({ size: step.size, lines: step.lines });
  }, [step.size, step.lines]);

  // With the phone's larger text nothing is cut: every line of it, and lib/wholeWords.ts gives a word room.
  const clamp = clamped && !expanded && !large;
  const canExpand = expandable && clamped;

  return (
    <Tag
      ref={ref as React.Ref<never>}
      data-fit-tier={tier}
      className={cn('min-w-0', (wholeWords || tier >= sizes.length) && !clamped || large ? '[overflow-wrap:normal]' : '[overflow-wrap:anywhere]', canExpand && 'cursor-pointer', className)}
      style={{
        fontSize: step.size,
        ...(clamp
          ? { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: step.lines, overflow: 'hidden' }
          : null),
        ...style,
      }}
      title={clamp ? text : undefined}
      aria-expanded={canExpand ? expanded : undefined}
      onClick={(e: React.MouseEvent<HTMLElement>) => {
        if (canExpand) setExpanded((v) => !v);
        onClick?.(e);
      }}
      {...rest}
    >
      {text}
    </Tag>
  );
};
