import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { onFontsChanged } from '@/lib/fontsChanged';
import { useLargeText } from '@/lib/textScale';
import { tryStyles } from '@/lib/tryStyles';
import { watchSize } from '@/lib/watchSize';

/** On how many lines its words are drawn. */
const linesOf = (el: Element) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  return new Set([...(range.getClientRects?.() ?? [])].filter((r) => r.width > 0).map((r) => Math.round(r.bottom))).size;
};

/**
 * The words of a row with something after them: a button, an amount. A name is never cut and no word goes in two, so
 * that thing stands beside them only while each `data-name` inside takes two lines at most; else it goes under them,
 * and they have the whole width. The row is `flex flex-wrap`, that thing the next element, `ml-auto`.
 * `lead`: the px taken before the words (a day, its gap). `on`: false where nothing follows.
 * With the phone's larger text the styles decide (large-text.css, lib/wholeWords.ts).
 */
export const WordsBeside: React.FC<{ as?: 'div' | 'span'; on?: boolean; lead?: number; className?: string; children: React.ReactNode } & React.HTMLAttributes<HTMLElement>> = ({ as = 'div', on = true, lead = 0, className, style, children, ...rest }) => {
  const Tag = as as 'div';
  const ref = React.useRef<HTMLDivElement>(null);
  const large = useLargeText();
  const [under, setUnder] = React.useState(false);
  React.useLayoutEffect(() => {
    const el = ref.current;
    const next = el?.nextElementSibling;
    if (!el || !next || !on || large) {
      setUnder(false);
      return;
    }
    const see = () => {
      if (!el.clientWidth) return;
      let goes = false;
      tryStyles(el, () => {
        // As wide as beside it, whatever it is now.
        el.style.flexBasis = 'min-content';
        goes = next.getBoundingClientRect().top >= el.getBoundingClientRect().bottom - 1 || [...el.querySelectorAll('[data-name]')].some((name) => linesOf(name) > 2);
      });
      setUnder(goes);
    };
    const stop = watchSize([el, next, el.parentElement], see);
    const words = new MutationObserver(see);
    words.observe(el, { childList: true, characterData: true, subtree: true });
    const stopFonts = onFontsChanged(see);
    return () => {
      stop();
      words.disconnect();
      stopFonts();
    };
  }, [on, large]);
  return (
    <Tag
      {...rest}
      ref={ref}
      data-under={under ? '' : undefined}
      style={{ ...style, '--lead': `${lead}px` } as React.CSSProperties}
      className={cn('min-w-0', on ? ['grow shrink', !large && 'max-w-[calc(100%-var(--lead))]', under ? 'basis-[calc(100%-var(--lead))]' : 'basis-[min-content]'] : 'flex-1', className)}
    >
      {children}
    </Tag>
  );
};
