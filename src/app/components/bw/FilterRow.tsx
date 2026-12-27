/**
 * The filters over a list, on one row, everywhere the same (Gear, Repertoire, Contracts & docs).
 *
 * - A finger pushes the row aside, and the choice in force is brought in sight.
 * - A mouse can't push it, and with larger text one or two words fill it: there the row keeps as many
 *   filters as fit, in their order, and a last chip, More, opens the others. The choice in force is
 *   always on the row. Never a second line: the list starts right under it.
 */
import React from 'react';
import { ChevronDown } from '@/app/components/icons';
import { useMediaQuery } from '@/app/hooks/useMediaQuery';
import { cn } from '@/app/components/ui/utils';
import { useSystemBack } from '@/lib/backStack';
import { onFontsChanged } from '@/lib/fontsChanged';
import { useT } from '@/lib/i18n';
import { useLargeText } from '@/lib/textScale';
import { watchSize } from '@/lib/watchSize';
import { AnchoredMenu } from './AnchoredMenu';
import { Selector } from './Form';

export interface FilterRowChoice<K extends string> {
  key: K;
  label: string;
  count?: number;
}

const GAP = 8;
/** Less than this isn't a difference: half a px too many already cut the chosen one's word ("AL…"). */
const NONE = 0.02;

/**
 * Which chips stay on a row `room` px wide: all when they fit; else the chosen one, and the others from the
 * first on until one doesn't fit beside the More chip (`more` px).
 */
export function chipsThatFit(widths: readonly number[], more: number, chosen: number, room: number, gap = GAP): number[] {
  const all = widths.map((_, i) => i);
  if (widths.reduce((sum, w) => sum + w, gap * (widths.length - 1)) <= room + NONE) return all;
  const keep = new Set(chosen >= 0 ? [chosen] : []);
  let left = room - more - (chosen >= 0 ? widths[chosen] + gap : 0);
  for (const i of all) {
    if (i === chosen) continue;
    left -= widths[i] + gap;
    if (left < -NONE) break;
    keep.add(i);
  }
  return all.filter((i) => keep.has(i));
}

export function FilterRow<K extends string>({
  label,
  choices,
  value,
  onPick,
  size = 'md',
}: {
  /** What they filter by, read out first ("Category"). */
  label: string;
  choices: readonly FilterRowChoice<K>[];
  value: K;
  onPick: (key: K) => void;
  size?: 'sm' | 'md';
}) {
  const t = useT();
  const mouse = useMediaQuery('(hover: hover) and (pointer: fine)');
  const large = useLargeText();
  const fits = mouse || large;
  const row = React.useRef<HTMLDivElement>(null);
  const more = React.useRef<HTMLSpanElement>(null);
  const menuId = React.useId();
  /** The chips on the row, by their place; null: all of them. */
  const [shown, setShown] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  /** Picked in the menu: the focus goes to its chip, once it is on the row. */
  const picked = React.useRef<K | null>(null);
  const at = choices.findIndex((c) => c.key === value);
  const words = choices.map((c) => `${c.key}|${c.label}|${c.count ?? ''}`).join('\n');

  React.useLayoutEffect(() => {
    const [el, last] = [row.current, more.current];
    if (!el || !last) return;
    const slots = () => Array.from(el.children).filter((x): x is HTMLElement => x instanceof HTMLElement && x !== last);
    if (!fits) {
      setShown(null);
      // The row alone moves (scrollIntoView could move the page too).
      return watchSize([el, slots()[at]], () => {
        const chip = slots()[at];
        if (!chip) return;
        const [box, r] = [el.getBoundingClientRect(), chip.getBoundingClientRect()];
        if (r.left < box.left + 16) el.scrollLeft -= box.left + 16 - r.left;
        else if (r.right > box.right - 16) el.scrollLeft += r.right - box.right + 16;
      });
    }
    const check = () => {
      // All of them at their own width, only while they are measured.
      const kids = [...slots(), last];
      const was = kids.map((k) => k.style.display);
      el.setAttribute('data-measuring', '');
      for (const k of kids) k.style.display = '';
      const widths = kids.map((k) => k.getBoundingClientRect().width);
      const room = el.getBoundingClientRect().width;
      kids.forEach((k, i) => (k.style.display = was[i]));
      el.removeAttribute('data-measuring');
      // Not on the page yet.
      if (room === 0) return;
      const keep = chipsThatFit(widths.slice(0, -1), widths[widths.length - 1], at, room);
      setShown(keep.length === kids.length - 1 ? null : keep.join(' '));
    };
    const stop = watchSize([el, el.parentElement, ...slots()], check);
    const stopFonts = onFontsChanged(check);
    return () => {
      stop();
      stopFonts();
    };
  }, [fits, words, at, size]);

  const onRow = shown === null ? null : new Set(shown.split(' ').filter(Boolean).map(Number));
  const rest = onRow ? choices.filter((_, i) => !onRow.has(i) && i !== at) : [];
  const menu = open && rest.length > 0;
  const moreButton = () => more.current?.querySelector('button') ?? null;
  const close = () => {
    setOpen(false);
    moreButton()?.focus({ preventScroll: true });
  };
  useSystemBack(menu, close);
  React.useEffect(() => {
    if (open && !rest.length) setOpen(false);
  }, [open, rest.length]);
  React.useEffect(() => {
    if (picked.current !== value) return;
    picked.current = null;
    (row.current?.children[at] as HTMLElement | undefined)?.querySelector('button')?.focus({ preventScroll: true });
  }, [value, at, shown]);

  return (
    <div ref={row} role="group" aria-label={label} className={fits ? 'bw-filter-row' : 'bw-chip-row'}>
      {choices.map((c, i) => (
        <span key={c.key} data-chosen={i === at || undefined} style={{ display: onRow && !onRow.has(i) && i !== at ? 'none' : undefined }}>
          <Selector size={size} selected={i === at} count={c.count} onClick={() => onPick(c.key)}>
            {c.label}
          </Selector>
        </span>
      ))}
      <span ref={more} data-more-filters style={{ display: rest.length ? undefined : 'none' }}>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={menu}
          aria-controls={menu ? menuId : undefined}
          aria-label={`${t('More', { context: 'filters' })}: ${label}`}
          onClick={() => setOpen(true)}
          className={cn(
            "relative rounded-full inline-flex items-center gap-1 bw-label-sm whitespace-nowrap border border-foreground/25 text-foreground cursor-pointer active:scale-[var(--press-scale,0.97)] transition-transform after:absolute after:inset-x-0 after:content-['']",
            size === 'sm' ? 'min-h-7 px-3 after:-inset-y-[9px]' : 'min-h-9 px-3.5 after:-inset-y-[5px]',
          )}
        >
          {t('More', { context: 'filters' })}
          <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden />
        </button>
      </span>
      {menu && (
        <AnchoredMenu id={menuId} anchor={moreButton()} onClose={close} className="min-w-[200px] max-w-[calc(100vw-32px)] p-1 rounded-[16px] bg-popover text-popover-foreground shadow-lg border border-border">
          <MenuList label={label} onTab={close}>
            {rest.map((c) => (
              <button
                key={c.key}
                type="button"
                role="menuitemradio"
                aria-checked={false}
                onClick={() => {
                  picked.current = c.key;
                  setOpen(false);
                  onPick(c.key);
                }}
                className="w-full min-h-11 px-3 py-1.5 rounded-[12px] flex items-center gap-4 text-left bw-body-md cursor-pointer hover:bg-muted focus-visible:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground"
              >
                <span className="flex-1 min-w-0 [overflow-wrap:anywhere]">{c.label}</span>
                {c.count != null && <span className="shrink-0 bw-label-sm text-muted-foreground">{c.count}</span>}
              </button>
            ))}
          </MenuList>
        </AnchoredMenu>
      )}
    </div>
  );
}

/** The menu's choices: the arrows, Home and End go through them, Tab leaves. */
function MenuList({ label, onTab, children }: { label: string; onTab: () => void; children: React.ReactNode }) {
  const list = React.useRef<HTMLDivElement>(null);
  const items = () => Array.from(list.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
  return (
    <div
      ref={list}
      role="group"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key === 'Tab') return onTab();
        const all = items();
        const now = all.indexOf(document.activeElement as HTMLElement);
        const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: all.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        all[(to + all.length) % all.length]?.focus();
      }}
    >
      {children}
    </div>
  );
}
