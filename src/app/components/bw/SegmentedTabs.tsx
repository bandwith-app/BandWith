import React from 'react';
import { Check, ChevronDown } from '@/app/components/icons';
import { useMediaQuery } from '@/app/hooks/useMediaQuery';
import { useLargeText } from '@/lib/textScale';
import { watchSize } from '@/lib/watchSize';
import { cn } from '@/app/components/ui/utils';

/* ─────────────────────────────────────────────────────────────────────────
 * Part U (U1.7 + U1.4): one control to switch views ("Songs · Setlists ·
 * Suggest", "Overview · Setlist · Rider · Money", "Everyone · Band ·
 * Deputies"). Selected = the inverse surface + a check, never lime.
 * 44 px tall at least; arrow keys move between tabs (WAI-ARIA tabs).
 * `variant="chips"` is the same control as a scrolling row of filter chips;
 * `variant="fit"` is the track as wide as its words, for wide screens (the gig,
 * Repertoire and Chat on a tablet): where the column is narrow the words stand closer, so none is out of sight.
 * ───────────────────────────────────────────────────────────────────────── */

export interface SegmentedTab<V extends string> {
  value: V;
  label: React.ReactNode;
  /** Shown after the label as "· 72". */
  count?: number;
  /** Accessible name when the label is not text. */
  ariaLabel?: string;
  /** Selected, a tap opens a list to choose from (`onChange` with the same value): an arrow after the label says so. */
  menu?: boolean;
  /** A band's or a person's name: it has the room the others leave, and goes on more lines rather than be cut. */
  name?: boolean;
  /** Not here now (a view this song has no words for): it keeps its place, faded. */
  disabled?: boolean;
}

export interface SegmentedTabsProps<V extends string> {
  tabs: SegmentedTab<V>[];
  value: V;
  onChange: (value: V) => void;
  /** Name of the group, read out first ("Repertoire views"). */
  label: string;
  /** `segmented` (equal widths, in a track; by their words when one has a count or opens a list of names), `chips` (a scrolling row), or `fit` (the track, as wide as its words). */
  variant?: 'segmented' | 'chips' | 'fit';
  /** Each tab's panel id, when the tabs drive panels (aria-controls). */
  panelId?: (value: V) => string;
  className?: string;
  /** `fit`: on two lines rather than a tab out of sight, under a finger too (the Track page's steps). */
  wrap?: boolean;
}

/**
 * A tab out of the row's end isn't seen: where the words don't fit, they stand closer, then without their counts,
 * then (`lines`: a mouse, which can't push the row aside, or larger text) on two lines. A finger pushes it: one row.
 */
const fitIn = (row: HTMLElement, lines: boolean) => {
  row.removeAttribute('data-tight');
  for (const step of lines ? ['close', 'words', 'wrap'] : ['close', 'words']) {
    if (row.scrollWidth <= row.clientWidth) return;
    row.setAttribute('data-tight', step);
  }
};

/** Chips in larger text, on a screen with the height for it: two lines, where that shows them all, rather than one cut at the row's start. */
const chipsIn = (row: HTMLElement) => {
  row.removeAttribute('data-two-lines');
  if (row.scrollWidth <= row.clientWidth || window.innerHeight < 520) return;
  row.setAttribute('data-two-lines', '');
  const tops = new Set(Array.from(row.children, (c) => (c as HTMLElement).offsetTop));
  if (tops.size > 2 || row.scrollWidth > row.clientWidth) row.removeAttribute('data-two-lines');
};
/**
 * A row pushed aside: what is cut at its start fades, so it doesn't read as another word ("My songs" was "Songs").
 * The fade ends with the cut chip: the one after it, often the one chosen, stays whole.
 */
const fadeStart = (row: HTMLElement) => {
  const start = row.getBoundingClientRect().left;
  const cut = Array.from(row.children, (c) => c.getBoundingClientRect()).find((c) => c.left < start - 1 && c.right > start + 4);
  row.toggleAttribute('data-pushed', !!cut);
  if (cut) row.style.setProperty('--bw-cut', `${Math.min(64, Math.round(cut.right - start))}px`);
};

export function SegmentedTabs<V extends string>({
  tabs,
  value,
  onChange,
  label,
  variant = 'segmented',
  panelId,
  className,
  wrap = false,
}: SegmentedTabsProps<V>) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const move = (from: number, dir: 1 | -1 | 'home' | 'end') => {
    const n = tabs.length;
    const by = dir === 'home' || dir === 1 ? 1 : -1;
    let to = dir === 'home' ? 0 : dir === 'end' ? n - 1 : (from + dir + n) % n;
    for (let i = 0; i < n && tabs[to].disabled; i++) to = (to + by + n) % n;
    if (tabs[to].disabled) return;
    onChange(tabs[to].value);
    refs.current[to]?.focus();
  };
  const chips = variant === 'chips';
  const fit = variant === 'fit';
  const mouse = useMediaQuery('(hover: hover) and (pointer: fine)');
  const large = useLargeText();
  const lines = wrap || mouse || large;
  // A row that scrolls: the one selected is in sight, however it was picked.
  const row = React.useRef<HTMLDivElement | null>(null);
  const at = chips || fit ? tabs.findIndex((x) => x.value === value) : -1;
  React.useLayoutEffect(() => {
    const [el, r] = [refs.current[at], row.current];
    if (!el || !r) return;
    // The row alone moves (scrollIntoView could move the page too).
    const show = () => {
      // The air beside it, or what is left of it: a name nearly as wide as the row lost its last letter to it.
      const edge = Math.max(0, Math.min(fit ? 4 : 16, (r.clientWidth - el.offsetWidth) / 2));
      const [left, right] = [el.offsetLeft - r.offsetLeft - edge, el.offsetLeft - r.offsetLeft + el.offsetWidth + edge];
      if (left < r.scrollLeft || el.offsetWidth + 2 * edge > r.clientWidth) r.scrollLeft = left;
      else if (right > r.scrollLeft + r.clientWidth) r.scrollLeft = right - r.clientWidth;
    };
    // Also after the row or the word itself changes size (larger text, a longer language).
    return watchSize([r, el], () => {
      if (fit) fitIn(r, lines);
      else if (large) chipsIn(r);
      else r.removeAttribute('data-two-lines');
      show();
      if (chips) fadeStart(r);
    });
  }, [at, fit, chips, large, lines, tabs.length]);
  const named = tabs.some((x) => x.name);
  // With counts the words differ in length: each has the room it needs ("Items · 16" was cut at 390 px).
  const counted = tabs.some((x) => x.count != null);
  return (
    <div
      ref={row}
      role="tablist"
      aria-label={label}
      data-fits-itself={fit || undefined}
      onScroll={chips ? (e) => fadeStart(e.currentTarget) : undefined}
      className={cn(
        chips
          ? 'flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 py-0.5 data-[two-lines]:flex-wrap data-[pushed]:[mask-image:linear-gradient(to_right,transparent,#000_var(--bw-cut,64px))]'
          : 'flex p-1 gap-1 rounded-full bg-foreground/[0.06] border border-border',
        fit && 'group/tabs self-start w-fit max-w-full overflow-x-auto scrollbar-hide data-[tight=wrap]:flex-wrap data-[tight=wrap]:rounded-[26px]',
        className,
      )}
    >
      {tabs.map((tab, i) => {
        const selected = tab.value === value;
        return (
          <button
            key={tab.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            disabled={tab.disabled}
            aria-selected={selected}
            aria-controls={panelId?.(tab.value)}
            aria-label={tab.ariaLabel}
            aria-haspopup={selected && tab.menu ? 'dialog' : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') move(i, 1);
              else if (e.key === 'ArrowLeft') move(i, -1);
              else if (e.key === 'Home') move(i, 'home');
              else if (e.key === 'End') move(i, 'end');
              else return;
              e.preventDefault();
            }}
            className={cn(
              'min-h-11 inline-flex items-center justify-center gap-1.5 rounded-full bw-label-sm whitespace-nowrap',
              'transition-[background-color,color,transform] active:scale-[var(--press-scale,0.97)]',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
              fit && 'group-data-[tight]/tabs:px-2.5 group-data-[tight]/tabs:gap-1',
              chips || fit ? 'shrink-0 px-4' : !named ? (counted ? 'flex-auto min-w-0 px-2' : 'flex-1 min-w-0 px-3') : tab.name ? 'flex-auto min-w-0 px-3' : 'flex-auto shrink-0 px-3',
              selected
                ? 'bg-surface-inverse text-surface-inverse-foreground'
                : chips
                  ? 'border-[1.5px] border-foreground/25 text-foreground'
                  : 'text-foreground/80',
              tab.disabled && 'opacity-40',
            )}
          >
            {selected && <Check className="w-4 h-4 shrink-0" aria-hidden />}
            <span className={tab.name ? 'whitespace-normal line-clamp-3 [overflow-wrap:anywhere] text-left leading-[1.15]' : fit ? undefined : 'truncate'}>{tab.label}</span>
            {selected && tab.menu && <ChevronDown className="w-4 h-4 shrink-0" aria-hidden />}
            {tab.count != null && (
              <span className={cn('opacity-70', fit && 'group-data-[tight=words]/tabs:sr-only group-data-[tight=wrap]/tabs:sr-only')} aria-hidden={false}>
                · {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
