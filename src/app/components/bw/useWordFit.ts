import React from 'react';
import { onFontsChanged } from '@/lib/fontsChanged';
import { watchSize } from '@/lib/watchSize';
import { tryStyles } from '@/lib/tryStyles';
import { useLargeText } from '@/lib/textScale';
import { ownSizeFirst } from '@/lib/wholeWords';

/** Smaller sizes (px) a screen title steps down to, after its class size. */
export const WORD_FIT_STEPS = {
  xl: [44, 36, 30],
  lg: [36, 30, 26],
  h1: [26, 22],
  /** Hub shell title (36 px `bw-display`). */
  hub: [30, 26, 22],
  /** A sheet's or a form's title (32 px `bw-h1`). */
  sheet: [28, 25, 22, 19, 17],
  /** A page's title beside its Back (24 px `bw-h2`). */
  bar: [21, 18, 16],
} as const;

/**
 * Whether any line of `el`'s text runs past its content box. The drawn line
 * boxes, not `scrollWidth`: that one is rounded to whole pixels, and a word
 * 0.6 px too wide still wraps its last letter ("BANDMITGLIEDE / R").
 */
function textOverflows(el: HTMLElement): boolean {
  const box = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const left = box.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
  const right = box.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
  const range = document.createRange();
  range.selectNodeContents(el);
  for (const r of range.getClientRects()) {
    if (r.width > 0 && (r.right > right + 0.01 || r.left < left - 0.01)) return true;
  }
  return false;
}

/**
 * A display title whose longest word must fit on a line: "BANDMITGLIEDER"
 * at 44 px is wider than a phone, and `overflow-wrap: anywhere` then breaks
 * it inside the word. Measures the element as drawn, first at its class
 * size, then at each of `steps`, and returns the first size (px) at which no
 * word runs out of the box — `undefined` while the class size fits, so the
 * stylesheet keeps the say (Duo and fold sizes). If no step fits, the last
 * one is returned and the word wraps as before; nothing is hidden.
 * `as`: the custom property that holds the size, for words whose rule divides it by the phone's enlargement
 * (BigDate): what is measured is then what is seen, at any text size.
 */
export function useWordFit(ref: React.RefObject<HTMLElement | null>, asked: readonly number[] | undefined, as?: `--${string}`) {
  // With the phone's larger text lib/wholeWords.ts finds the size, step by step of a quarter of a px: these steps took a
  // title under its size at the normal text (44 to 27). With `as` they are the sizes as seen.
  const large = useLargeText();
  const steps = large && !as ? undefined : asked;
  const [size, setSize] = React.useState<number | undefined>(undefined);
  const key = steps?.join(',') ?? '';

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !steps?.length) {
      setSize(undefined);
      return;
    }
    let lastWidth = -1;
    let lastText = '';

    const fit = (force = false) => {
      const width = el.clientWidth;
      const text = el.textContent ?? '';
      if (width === 0 || (!force && width === lastWidth && text === lastText)) return;
      lastWidth = width;
      lastText = text;
      let chosen: number | undefined = steps[steps.length - 1];
      ownSizeFirst(el);
      tryStyles(el, () => {
        // A word too wide for the line now runs out of the box (scrollWidth)
        // instead of wrapping inside itself.
        el.style.overflowWrap = 'normal';
        el.style.wordBreak = 'normal';
        // First the class size; with `as`, the first of the steps.
        for (const step of as ? steps : [undefined, ...steps]) {
          if (as) el.style.setProperty(as, `${step}px`);
          else el.style.fontSize = step === undefined ? '' : `${step}px`;
          if (!textOverflows(el)) {
            chosen = step;
            break;
          }
        }
      });
      setSize(chosen);
    };

    // No transition while it takes its size (index.css).
    el.setAttribute('data-word-fit', '');
    const stop = watchSize(el, () => fit());
    // A title that changes in place (band renamed, language switched).
    const mo = new MutationObserver(() => fit());
    mo.observe(el, { childList: true, characterData: true, subtree: true });
    const stopFonts = onFontsChanged(() => fit(true));
    return () => {
      stopFonts();
      stop();
      mo.disconnect();
    };
  }, [ref, key, as]);

  return size;
}
