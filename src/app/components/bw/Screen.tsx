import React from 'react';
import { AboveButtonHome, AboveButtonSlot } from '@/app/components/bw/AboveButton';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, ChevronRight, Search, X } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { t } from '@/lib/i18n';
import { RailHeaderActions, useRailAction, useRailBack, useRailHeaderSlot, useRailOwnsChrome, useRailSearch } from '@/lib/railActions';
import { MARK_AT_THE_EDGE, OfflineDot, useOfflineNamed } from '@/app/components/bw/OfflineDot';
import { SheetTitle } from '@/app/components/bw/SheetTitle';
import { useSheetDrag } from '@/app/components/bw/useSheetDrag';
import { useErrorInView } from '@/app/components/bw/useErrorInView';
import { useWordFit, WORD_FIT_STEPS } from '@/app/components/bw/useWordFit';
import { useRailLayout } from '@/lib/deviceRegions';
import { useSystemBack } from '@/lib/backStack';
import { useFocusTrap } from '@/lib/focusTrap';
import { presets } from '@/styles/motion';
import { useLeavesForNotice } from '@/app/nav/useLeavesWithList';
import { useLeaveGuard, type LeaveGuardOptions } from '@/app/components/bw/LeaveGuard';
import { useSheetTone } from '@/lib/onStage';
import { watchSize } from '@/lib/watchSize';
import { useSheetUp } from '@/lib/sheetsUp';
import { useLockOk } from '@/lib/liveLockLayer';
import { MetaLine } from '@/app/components/ui/MetaLine';

/* ─────────────────────────────────────────────────────────────────────────
 * Screen building blocks, 1:1 with the Figma components:
 *   Icon Button · Badge (Tag) · Screen header (Row + Kicker) · Input (search)
 *   · Sheet + Sheet Header · List Row · Card.
 * Use these instead of ad-hoc classes so every screen stays on the system.
 * ───────────────────────────────────────────────────────────────────────── */

/* ────────────────────────────── Icon Button ────────────────────────────── */

export type IconButtonStyle = 'outline' | 'filled' | 'accent' | 'ghost' | 'event' | 'sheet';

const ICON_BTN_STYLE: Record<IconButtonStyle, string> = {
  outline: 'border-[1.5px] border-foreground text-foreground',
  filled: 'bg-surface-inverse text-surface-inverse-foreground',
  /** The page's one main action, when it is an icon (Send). */
  accent: 'bg-accent text-accent-foreground',
  ghost: 'text-foreground',
  event: 'border-[1.5px] border-current',
  sheet: 'border-[1.5px] border-sheet-foreground/85 text-sheet-foreground',
};

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible name (required: the button has no visible text). */
  label: string;
  icon: React.ReactNode;
  variant?: IconButtonStyle;
  /** SM 36 (icon 16) · MD 44 (icon 20). SM keeps a 44 hit area. */
  size?: 'sm' | 'md';
  /** Icon to use when the button moves into the iPhone Duo rail. */
  railIcon?: React.ReactNode;
  /** Unread count shown on the button in the iPhone Duo rail. */
  railBadge?: number;
  /** The page's way back, or the last button of the top bar: with no signal and no bar it says so. */
  offlineMark?: boolean | 'edge';
  /** Filled disc in the rail (defaults to the Filled variant). Closes never are. */
  railProminent?: boolean;
}

/**
 * Inside RailHeaderActions on the iPhone Duo the button hands itself to the
 * rail (Figma "Duo/Side Actions") and renders nothing in the top bar.
 */
const RailSlotIconButton = React.forwardRef<
  HTMLButtonElement,
  IconButtonProps & { railSlot: { pane?: boolean; base?: boolean } }
>(({ railSlot: slot, railIcon, railBadge, railProminent, ...props }, ref) => {
  const { label, icon, variant, className, onClick, disabled } = props;
  // The rail's button stands for this one: a menu opens beside it (with no button at all, More opened nothing on the Duo).
  const run = onClick ? (button?: HTMLElement) => onClick({ currentTarget: button, target: button } as unknown as React.MouseEvent<HTMLButtonElement>) : undefined;
  const inRail = useRailAction(run, {
    label,
    icon: railIcon ?? icon,
    pane: slot.pane,
    base: slot.base,
    prominent: railProminent ?? variant === 'filled',
    destructive: /\btext-destructive\b/.test(className ?? ''),
    disabled: !!disabled,
    badgeCount: railBadge,
  });
  if (inRail) return null;
  return <PlainIconButton ref={ref} {...props} />;
});
RailSlotIconButton.displayName = 'RailSlotIconButton';

/** Figma "Icon Button" (Outline / Filled / Ghost / Event, SM / MD). */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>((props, ref) => {
  const slot = useRailHeaderSlot();
  if (slot) return <RailSlotIconButton ref={ref} railSlot={slot} {...props} />;
  const { railIcon: _ri, railBadge: _rb, railProminent: _rp, ...rest } = props;
  return <PlainIconButton ref={ref} {...rest} />;
});
IconButton.displayName = 'IconButton';

const PlainIconButton = React.forwardRef<HTMLButtonElement, Omit<IconButtonProps, 'railIcon' | 'railBadge' | 'railProminent'>>(
  ({ label, icon, variant = 'outline', size = 'md', className, type = 'button', offlineMark = false, ...rest }, ref) => {
    const { name, off } = useOfflineNamed(label, !!offlineMark);
    return (
    <button
      ref={ref}
      type={type}
      aria-label={name}
      title={name}
      className={cn(
        'relative inline-flex items-center justify-center rounded-full shrink-0 transition-[transform,opacity]',
        'active:scale-[var(--press-scale,0.97)] disabled:opacity-40',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
        size === 'md' ? 'w-11 h-11 [&_svg]:w-5 [&_svg]:h-5' : 'w-9 h-9 [&_svg]:w-4 [&_svg]:h-4',
        // 36 px, a 44 px tap: 6 px each way (the hit area starts inside the border; 4 px gave 41).
        size === 'sm' && "after:absolute after:-inset-1.5 after:content-['']",
        ICON_BTN_STYLE[variant],
        className,
      )}
      {...rest}
    >
      {icon}
      {off && <OfflineDot className={cn(offlineMark === 'edge' && MARK_AT_THE_EDGE, variant === 'event' && 'bg-black text-white')} />}
    </button>
    );
  },
);
PlainIconButton.displayName = 'PlainIconButton';

/**
 * A header's trailing button (close, delete, new…). On the iPhone Duo it
 * moves into the side rail's Side Actions; elsewhere it is an IconButton.
 * `pane`: it belongs to a trailing-pane detail on the open display.
 */
export const HeaderAction: React.FC<IconButtonProps & { pane?: boolean }> = ({ pane, ...props }) => (
  <RailHeaderActions pane={pane}>
    <IconButton {...props} />
  </RailHeaderActions>
);

/**
 * Back button for screens and details. On iPhone Duo it moves into the side
 * rail (Figma "Duo/Side Actions") and renders nothing here.
 */
export const NavBackButton: React.FC<
  Omit<IconButtonProps, 'icon' | 'label' | 'onClick'> & {
    label?: string;
    onClick: () => void;
    icon?: React.ReactNode;
    /** iPhone Duo open: this back belongs to a trailing-pane detail. */
    pane?: boolean;
    /** iPhone Duo: keep the rail's tab bar visible (tab-level screens). */
    keepTabs?: boolean;
  }
> = ({ label = t('Back'), onClick, icon, pane = false, keepTabs = false, ...rest }) => {
  const inRail = useRailBack(onClick, label, true, pane, false, keepTabs);
  if (inRail) return null;
  return <IconButton label={label} icon={icon ?? <ArrowLeft />} onClick={onClick} offlineMark {...rest} />;
};

/**
 * "← Members": the way back to the section a detail was opened from (12-20
 * cases 1, 2). A text pill, so the section's name says where it goes.
 */
export const SectionBack: React.FC<{
  label: string;
  onClick: () => void;
  /** `label` is the whole text ("Back to the quote"), not a place's name. */
  full?: boolean;
  className?: string;
}> = ({ label, onClick, full = false, className }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={full ? label : t('Back to {name}', { name: label })}
    data-testid="section-back"
    className={cn(
      'self-start min-h-11 -ml-1 pl-2 pr-4 rounded-full inline-flex items-center gap-2 text-foreground',
      'bw-label-sm hover:bg-foreground/[0.06] active:scale-[var(--press-scale,0.97)] transition-transform',
      'outline-none focus-visible:ring-2 focus-visible:ring-ring',
      className,
    )}
  >
    <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden />
    <span className="truncate">{label}</span>
  </button>
);

/* ───────────────────────────────── Tag ───────────────────────────────── */

export type TagStyle = 'solid' | 'outline' | 'accent' | 'subtle' | 'gig' | 'rehearsal' | 'quote' | 'personal' | 'past';

const TAG_STYLE: Record<TagStyle, string> = {
  solid: 'bg-surface-inverse text-surface-inverse-foreground',
  outline: 'border border-foreground text-foreground',
  accent: 'bg-accent text-accent-foreground',
  subtle: 'bg-foreground/[0.08] text-foreground',
  gig: 'bg-accent-gig text-accent-gig-foreground',
  rehearsal: 'bg-accent-rehearsal text-accent-rehearsal-foreground',
  quote: 'bg-accent-quote text-accent-quote-foreground',
  personal: 'bg-accent-personal text-accent-personal-foreground',
  past: 'bg-accent-past text-accent-past-foreground',
};

/** Figma "Badge": 16pt pill, Label/XS. Event styles use the event colours. */
export const Tag: React.FC<{ children: React.ReactNode; variant?: TagStyle; icon?: React.ReactNode; className?: string }> = ({
  children,
  variant = 'subtle',
  icon,
  className,
}) => (
  <span
    data-tag=""
    className={cn(
      'inline-flex items-center gap-1 h-4 px-1.5 rounded-full bw-label-xs whitespace-nowrap shrink-0 [&_svg]:w-2.5 [&_svg]:h-2.5',
      TAG_STYLE[variant],
      className,
    )}
  >
    {icon}
    {children}
  </span>
);

/* ───────────────────────────── Context line ───────────────────────────── */

export type ContextTone = 'turn' | 'gig' | 'rehearsal' | 'quote' | 'personal' | 'danger' | 'muted';

const CONTEXT_DOT: Record<ContextTone, string> = {
  // Lime only when something is the viewer's turn (Part U lime rule).
  turn: 'bg-accent',
  gig: 'bg-accent-gig',
  rehearsal: 'bg-accent-rehearsal',
  quote: 'bg-accent-quote',
  personal: 'bg-accent-personal',
  danger: 'bg-destructive-solid',
  muted: 'bg-muted-foreground/60',
};

/**
 * Part U: the line under every title, a dot + mono text
 * ("Gig in 2 days · 3 of 5 ready", "85 songs · 72 ready").
 */
export const ContextLine: React.FC<{ children: React.ReactNode; tone?: ContextTone; className?: string }> = ({
  children,
  tone = 'muted',
  className,
}) => (
  <p className={cn('flex items-baseline gap-2 bw-label-sm text-muted-foreground', className)}>
    {/* On the first line, however many there are (the empty character makes its box one line high). */}
    <span aria-hidden className="shrink-0 flex items-center before:content-['\200b']">
      <span className={cn('w-2 h-2 rounded-full', CONTEXT_DOT[tone])} />
    </span>
    {/* Facts break between one and the next, never inside one or with a "·" first on a line. */}
    {typeof children === 'string' && children.includes(' · ') ? <MetaLine text={children} /> : <span className="min-w-0">{children}</span>}
  </p>
);

/* ──────────────────────────── Screen header ──────────────────────────── */

export interface ScreenHeaderProps {
  /** Back action; omit on root screens. */
  onBack?: () => void;
  backLabel?: string;
  /** Right-hand controls (IconButtons), e.g. a Filled "+" for create. */
  actions?: React.ReactNode;
  /** Micro-caps line above the title (Label/SM). */
  overline?: React.ReactNode;
  title?: React.ReactNode;
  /** Display/LG (default) · Display/XL for hero screens · H1 for dense ones. */
  titleSize?: 'xl' | 'lg' | 'h1';
  /** Part U context line under the title (dot + mono text). */
  context?: React.ReactNode;
  contextTone?: ContextTone;
  /** Extra content under the title (filters, segmented control…). */
  children?: React.ReactNode;
  /** Stick the control row to the top while the page scrolls. */
  sticky?: boolean;
  /**
   * Part U · U1.3, for two-line display titles: once the title has scrolled
   * away, the Back/actions row stays pinned at the top and shows this
   * one-line title between them.
   */
  collapseTitle?: string;
  /**
   * iPhone Duo open: the screen is on the trailing page (`bw-pane-detail`),
   * so its Back and actions leave the leading page's entries in the rail.
   */
  pane?: boolean;
  className?: string;
}

/**
 * The collapsing header (U1.3): `collapsed` is true once the big title has
 * gone under the pinned Back/actions row.
 */
/** `at`: another column than before (a tablet turned): looked at again. */
export function useCollapsingHeader(on: boolean, at?: string) {
  const rowRef = React.useRef<HTMLDivElement>(null);
  const titleRef = React.useRef<HTMLHeadingElement>(null);
  const [collapsed, setCollapsed] = React.useState(false);
  React.useLayoutEffect(() => {
    if (!on) return;
    const row = rowRef.current;
    const title = titleRef.current;
    if (!row || !title) return;
    // 6: the space under the letters. A short page may stop there, with neither the big name nor the small one in sight.
    const check = () => setCollapsed(title.getBoundingClientRect().bottom <= row.getBoundingClientRect().bottom + (title.offsetHeight ? 6 : 0));
    check();
    // The page scroller is the nearest scrolling ancestor (hubs scroll their own pane).
    let scroller: HTMLElement | Window = window;
    for (let p = row.parentElement; p; p = p.parentElement) {
      const oy = getComputedStyle(p).overflowY;
      if (oy === 'auto' || oy === 'scroll') {
        scroller = p;
        break;
      }
    }
    scroller.addEventListener('scroll', check, { passive: true });
    return () => scroller.removeEventListener('scroll', check);
  }, [on, at]);
  return { rowRef, titleRef, collapsed };
}

/**
 * The page's small name in the pinned row, once the big one has gone under it. Until then it is not there for
 * anybody (`invisible`), only its place. A long one takes two lines of the row ("ROOFTOP SE…" said nothing,
 * 12-26); with the phone's text enlarged as many as it needs, every word whole (src/styles/large-text.css,
 * lib/wholeWords.ts).
 */
export const HeadName: React.FC<{ shown: boolean; children: React.ReactNode }> = ({ shown, children }) => (
  <span
    aria-hidden
    className={cn(
      'bw-head-name bw-whole-words flex-1 min-w-0 line-clamp-2 [overflow-wrap:anywhere] bw-h3 transition-[opacity,visibility] duration-150',
      shown ? 'opacity-100' : 'opacity-0 invisible',
    )}
  >
    {children}
  </span>
);

/**
 * A pinned header that takes more than half the screen (a phone on its side with larger text) would
 * leave the page no room: then it scrolls away with the page.
 */
export function useRoomToPin(on: boolean) {
  const headerRef = React.useRef<HTMLElement>(null);
  const [room, setRoom] = React.useState(true);
  React.useLayoutEffect(() => {
    const header = headerRef.current;
    if (!on || !header) return;
    const check = () => setRoom(header.offsetHeight <= window.innerHeight * 0.5);
    const stop = watchSize(header, check);
    window.addEventListener('resize', check);
    return () => {
      stop();
      window.removeEventListener('resize', check);
    };
  }, [on]);
  return { headerRef, room };
}

/**
 * A hyphenated word in a title ("year-end", "sound-check") stays whole: the
 * browser would otherwise break after the hyphen on a narrow screen and leave
 * "END" alone on the next line. Other words still wrap. A word wider than the
 * whole line (large text) breaks: nothing runs off the screen. Only plain-string
 * titles are touched; a node is the caller's own markup.
 */
export const keepHyphenatedWhole = (title: React.ReactNode): React.ReactNode => {
  if (typeof title !== 'string' || !/\p{L}-\p{L}/u.test(title)) return title;
  return title.split(/(\S*\p{L}-\p{L}\S*)/u).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="inline-block max-w-full">
        {part}
      </span>
    ) : (
      part
    ),
  );
};

/**
 * Figma screen "Header": a 44pt row with the back button (Outline MD) and
 * actions on the right, then the Kicker (overline + display title).
 * Pads for the status bar itself.
 */
export const ScreenHeader: React.FC<ScreenHeaderProps> = ({
  onBack,
  backLabel = t('Back'),
  actions,
  overline,
  title,
  titleSize = 'lg',
  context,
  contextTone,
  children,
  sticky = false,
  collapseTitle,
  pane = false,
  className,
}) => {
  // iPhone Duo: Back lives in the side rail, so the row only remains for actions.
  const backInRail = useRailBack(onBack, backLabel, true, pane);
  const showBack = !!onBack && !backInRail;
  // ...and the actions (IconButtons) join it too, so the row goes away.
  const railOwns = useRailOwnsChrome();
  const actionsInRow = !!actions && !railOwns;
  const hasRow = showBack || actionsInRow;
  const collapse = !!collapseTitle && hasRow && !!title;
  const { rowRef, titleRef, collapsed } = useCollapsingHeader(collapse);
  const { headerRef, room } = useRoomToPin(sticky && !collapse);
  // A long word (German "BANDMITGLIEDER") steps the title down instead of breaking.
  const fitSize = useWordFit(titleRef, title ? WORD_FIT_STEPS[titleSize] : undefined);
  return (
  <header
    ref={headerRef}
    data-collapsed={collapse ? (collapsed ? 'true' : 'false') : undefined}
    // Collapsing: the header steps out of the layout (`contents`) so its row
    // can stick to the top of the page while the title scrolls under it.
    className={cn(
      collapse ? 'contents' : 'px-4 flex flex-col gap-3 bg-background',
      // (What scrolls under it stops a little below its words, not at their feet.)
      sticky && !collapse && room && 'sticky top-0 z-30 shadow-[0_8px_0_0_var(--color-background)]',
      !collapse && className,
    )}
    style={collapse ? undefined : { paddingTop: 'calc(var(--safe-top) + 8px)' }}
  >
    {hasRow && (
      // Collapsing, the row is a child of the page's own column: a long list squeezed it, and Back lay over the
      // band's name (12-26).
      <div
        ref={rowRef}
        className={cn('bw-head-row flex items-center gap-3 min-h-11', collapse && cn('shrink-0 sticky top-0 z-30 px-4 pb-2 bg-background', className))}
        style={collapse ? { paddingTop: 'calc(var(--safe-top) + 8px)' } : undefined}
      >
        {showBack && <IconButton label={backLabel} icon={<ArrowLeft />} onClick={onBack} offlineMark />}
        {collapse ? (
          <HeadName shown={collapsed}>{collapseTitle}</HeadName>
        ) : (
          <div className="flex-1" />
        )}
        {actionsInRow && <div className="flex items-center gap-2">{actions}</div>}
      </div>
    )}
    {actions && railOwns && <RailHeaderActions pane={pane}>{actions}</RailHeaderActions>}
    {(overline || title) && (
      <div className={cn('bw-head-titles flex flex-col gap-1 min-w-0', collapse && cn('shrink-0 px-4 pt-1', className))}>
        {overline && <p className="bw-label-sm text-muted-foreground">{overline}</p>}
        {title && (
          <h1
            ref={titleRef}
            className={cn(
              'text-foreground [overflow-wrap:anywhere]',
              titleSize === 'xl' && 'bw-display-xl',
              titleSize === 'lg' && 'bw-display-lg',
              titleSize === 'h1' && 'bw-h1',
            )}
            style={fitSize ? { fontSize: fitSize } : undefined}
          >
            {keepHyphenatedWhole(title)}
          </h1>
        )}
        {context && <ContextLine tone={contextTone} className="mt-1">{context}</ContextLine>}
      </div>
    )}
    {collapse && children ? <div className={cn('px-4 pt-3 flex flex-col gap-3', className)}>{children}</div> : children}
  </header>
  );
};

/** A `bw-fold-form`'s one column. As a laptop its two halves are the scroller's own children; elsewhere head and rows
 *  share a box, so the head's Back (`collapseTitle`) stays all the way down. */
export const FoldColumn: React.FC<{ split: boolean; children: React.ReactNode }> = ({ split, children }) =>
  split ? <>{children}</> : <div className="max-w-2xl mx-auto w-full">{children}</div>;

/* ───────────────────────────── Search field ───────────────────────────── */

export interface SearchFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  /** Accessible name (visually hidden, like the Figma search Input). */
  label?: string;
  /**
   * Stay in the screen on iPhone Duo too, instead of moving into the rail:
   * for screens whose whole purpose is the search (Search events).
   */
  inline?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  /** Said instead of the placeholder where that would be cut (a long language, large text): a hint can't go on two lines. */
  shortHint?: string;
}

/** Figma "Input" used as a search: 52pt white pill, search icon, Body/LG. */
export const SearchField: React.FC<SearchFieldProps> = ({ value, onChange, label = t('Search'), placeholder, className, inline = false, inputRef, shortHint, ...rest }) => {
  const pillRef = React.useRef<HTMLLabelElement>(null);
  const wordsRef = React.useRef<HTMLSpanElement>(null);
  const [cut, setCut] = React.useState(false);
  // iPhone Duo: the search moves into the side rail (Figma "Duo/Rail Search Field").
  const inRail = useRailSearch(inline ? null : {
    label,
    value,
    onChange,
    placeholder: typeof placeholder === 'string' ? placeholder : undefined,
    autoFocus: !!rest.autoFocus,
    onKeyDown: rest.onKeyDown,
  });
  const away = inRail && !inline;
  // The hint's own words, out of sight, against the room they have: both change with the pane and with the phone's text.
  React.useLayoutEffect(
    () => {
      if (!shortHint || away) return;
      const words = wordsRef.current;
      const field = pillRef.current?.querySelector('input');
      return words && field ? watchSize([field, words], () => setCut(words.offsetWidth > field.clientWidth)) : undefined;
    },
    [shortHint, placeholder, away],
  );
  if (away) return null;
  return (
  <label
    ref={pillRef}
    className={cn(
      'relative flex items-center gap-3 h-[52px] px-4 rounded-full bg-field border border-border text-foreground',
      'focus-within:border-2 focus-within:border-foreground transition-[border-color]',
      className,
    )}
  >
    <span className="sr-only">{label}</span>
    <Search className="w-5 h-5 shrink-0" aria-hidden />
    {shortHint && (
      <span aria-hidden className="absolute inset-0 overflow-hidden invisible pointer-events-none">
        <span ref={wordsRef} className="absolute left-0 top-0 whitespace-nowrap bw-body-lg">{placeholder}</span>
      </span>
    )}
    <input
      ref={inputRef}
      type="search"
      enterKeyHint="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={cut && shortHint ? shortHint : placeholder}
      className="flex-1 min-w-0 bg-transparent outline-none bw-body-lg placeholder:text-muted-foreground/60 [&::-webkit-search-cancel-button]:hidden"
      {...rest}
    />
    {value && (
      <button type="button" onClick={() => onChange('')} aria-label={t('Clear search')} className="-m-2 p-2 shrink-0 text-muted-foreground">
        <X className="w-4 h-4" />
      </button>
    )}
  </label>
  );
};

/* ──────────────────────────────── Card ──────────────────────────────── */

/** Figma content card: bg/card, radius 24, padding 16, gap 12. */
export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...rest }) => (
  <div className={cn('bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-3', className)} {...rest} />
);

/* ─────────────────────────────── List Row ─────────────────────────────── */

export interface ListRowProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** 20pt icon shown in a 40pt subtle circle (Type=Navigation). */
  icon?: React.ReactNode;
  /** Right side: a value (Numeric/LG), a Toggle, or nothing for a chevron. */
  trailing?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}

/** Figma "List Row" (Navigation / Value / Toggle). data-* attributes go on the row itself (a spot, src/lib/spotlight.ts). */
export const ListRow: React.FC<ListRowProps> = ({ title, subtitle, icon, trailing, onClick, className, ...marks }) => {
  const body = (
    <>
      {icon && (
        <span className="w-10 h-10 rounded-full bg-foreground/[0.08] flex items-center justify-center shrink-0 [&_svg]:w-5 [&_svg]:h-5">
          {icon}
        </span>
      )}
      <span className="flex-1 min-w-0 flex flex-col gap-1 text-left">
        <span className="bw-body-lg text-foreground truncate">{title}</span>
        {/* Said whole: a line cut in the middle of what it does says nothing. */}
        {subtitle && <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{subtitle}</span>}
      </span>
      {trailing ?? (onClick ? <ChevronRight className="w-5 h-5 shrink-0" aria-hidden /> : null)}
    </>
  );
  const cls = cn('w-full flex items-center gap-3 p-4 rounded-[16px] bg-card text-foreground', className);
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, 'active:scale-[0.99] transition-transform')} {...marks}>
      {body}
    </button>
  ) : (
    <div className={cls} {...marks}>{body}</div>
  );
};

/* ──────────────────────────────── Sheet ──────────────────────────────── */

export interface BwSheetProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  overline?: React.ReactNode;
  /** Left out, the sheet is as light or dark as the page it opens from, and black in Live. `dark`: always black. */
  tone?: 'dark' | 'light';
  /** Pinned bottom area (primary action). */
  footer?: React.ReactNode;
  children?: React.ReactNode;
  closeLabel?: string;
  /** Ids of what is read out with the title when it opens (a question's consequences). */
  describedBy?: string;
  zIndex?: number;
  /**
   * iPhone Duo open: the sheet belongs to the leading page instead of the
   * trailing one (Figma "Open · Home / Switch band | Band / Create band").
   */
  leading?: boolean;
  /** The Duo as a laptop: a tap on the upright half closes it too, and does nothing else (a list of options). */
  closesAnywhere?: boolean;
  /**
   * Render on <body> (default). iOS WebKit clips a fixed layer to any
   * scrolling ancestor: a sheet declared inside a list-column hub (Members,
   * Contracts, Gear…) or the home scroller stayed on the leading page while
   * it was placed on the trailing one, so nothing showed on the open iPhone
   * Duo. On <body> the sheet still stacks above the layer that opened it
   * (see `hostZ`).
   */
  portal?: boolean;
  /**
   * A picker (songs, dates…): on the iPhone Duo open, the form that opened it
   * moves to the leading page while it is open, the picker takes the
   * trailing page (Figma "Open · New gig / 2 | Picker / Date").
   */
  picker?: boolean;
  /**
   * Tablet: open as a popover above the nav's create button (iPad "Create"
   * menu) instead of a centred card.
   */
  navAnchor?: boolean;
  /** An extra button beside Close in the header, e.g. the Academy "?". */
  headerAction?: React.ReactNode;
  /** Extra classes on the sheet itself, for a sheet with its own sizing rule (`bw-sheet-roomy`, index.css). */
  className?: string;
  /**
   * A form in the sheet (Dec 20 feedback 23): with `dirty` true, the X, a tap
   * outside, a swipe down and Back ask first (Save / Keep editing / Discard,
   * see useLeaveGuard), and so does navigation through runGuarded.
   */
  leaveGuard?: LeaveGuardOptions;
  /**
   * false: a sheet that takes another sheet's place (its content was loading
   * there) shows at once, without rising again. Default true.
   */
  appear?: boolean;
  /** Back returns to where it was scrolled to (leftScroll). */
  scrolls?: { 'data-left-scroll': string };
}

/**
 * Bottom sheet with the Figma "Sheet Header" (grabber, overline, H1 title,
 * Outline SM close). What is inside uses the page's own colors (bg-card, text-muted-foreground…): on a
 * black sheet they are the dark theme's by themselves.
 */
export const BwSheet: React.FC<BwSheetProps> = ({
  open,
  onClose: close,
  title,
  overline,
  tone,
  footer,
  children,
  closeLabel = t('Close'),
  describedBy,
  zIndex: ownZ = 90,
  leading = false,
  closesAnywhere = false,
  portal = true,
  picker = false,
  navAnchor = false,
  headerAction,
  className,
  leaveGuard,
  appear = true,
  scrolls,
}) => {
  const lockOk = useLockOk();
  const titleId = React.useId();
  const live = useSheetTone();
  const [onDark, setOnDark] = React.useState(false);
  const dark = (tone ?? (onDark ? 'dark' : live)) === 'dark';
  // On <body> the sheet no longer sits inside the stacking context of the
  // layer that opened it (a hub at z 70, a detail at z 120…): an anchor left
  // in place reads that layer's z-index so the scrim and the sheet stay above
  // it, whatever zIndex the caller passed.
  const anchorRef = React.useRef<HTMLSpanElement | null>(null);
  const [hostZ, setHostZ] = React.useState(0);
  React.useLayoutEffect(() => {
    if (!open || !portal) return;
    // Opened from something always dark (not from the dark theme, which is on <html>).
    const around = anchorRef.current?.closest('.dark');
    setOnDark(!!around && around !== document.documentElement);
    let z = 0;
    for (let el = anchorRef.current?.parentElement ?? null; el && el !== document.body; el = el.parentElement) {
      const v = Number.parseInt(getComputedStyle(el).zIndex, 10);
      if (Number.isFinite(v)) z = Math.max(z, v);
    }
    setHostZ(z);
  }, [open, portal]);
  const zIndex = portal ? Math.max(ownZ, hostZ + 2) : ownZ;
  // Every way out of the sheet goes through the guard (asks only when dirty).
  const closeRef = React.useRef(close);
  closeRef.current = close;
  const guard = useLeaveGuard({
    ...leaveGuard,
    dirty: open && !!leaveGuard?.dirty,
    zIndex: leaveGuard?.zIndex ?? zIndex + 10,
    // Navigation left after Save or Discard: the sheet closes too.
    onLeave: () => closeRef.current(),
  });
  const guardRef = React.useRef(guard.leave);
  guardRef.current = guard.leave;
  const onClose = React.useCallback(() => guardRef.current(() => closeRef.current()), []);
  // A form's sheet goes when a notification opens its page (asked first, when something was typed).
  useLeavesForNotice(open && !!leaveGuard, () => closeRef.current());
  // Tablet-sized window: a centred card (or a popover above the nav) that
  // fades in, instead of a sheet rising from the bottom edge.
  const { wide, rail } = useRailLayout();
  const card = wide && !rail;
  const enter = card ? { opacity: 0, y: 16, scale: 0.98 } : { y: '100%' };
  // iPhone Duo (Figma "Home / Create menu", "Event / Fee & payouts sheet"):
  // the sheet keeps its own close and the rail stays as the screen beneath
  // had it; where that screen has a Back, Back closes the sheet first.
  useRailBack(open ? onClose : undefined, closeLabel, open && zIndex < 190, true, true);
  const drag = useSheetDrag(onClose);
  // Android Back and Escape close the top sheet first, before the screen
  // beneath it (registered on open, so above its parent's handler).
  useSystemBack(open, () => {
    onClose();
    return true;
  });
  // Focus moves into the sheet when it opens (screen readers, keyboard),
  // Tab and Shift+Tab stay inside it while it is the top layer, and focus
  // returns to what opened it when it closes.
  const sheetRef = React.useRef<HTMLDivElement | null>(null);
  useFocusTrap(sheetRef, open);
  useSheetUp(open);
  const errorInView = useErrorInView();

  // Over Live nothing else can be tapped: its Next stood beside the sheet, where the rail is on other pages.
  const overLive = open && !!document.querySelector('[data-bw-stage]');
  const sheet = (
    <AnimatePresence initial={appear}>
      {open && (
        <>
          <motion.div {...lockOk}
            key="bw-sheet-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className={cn('bw-rail-sheet fixed inset-0 bg-black/60', leading && 'bw-leading-sheet', (closesAnywhere || overLive) && 'bw-scrim-whole', overLive && 'bw-scrim-live')}
            style={{ zIndex: zIndex - 1 }}
            onClick={onClose}
          />
          <motion.div {...lockOk}
            key="bw-sheet"
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={describedBy}
            tabIndex={-1}
            initial={enter}
            animate={card ? { opacity: 1, y: 0, scale: 1 } : { y: 0 }}
            exit={enter}
            transition={card ? presets.sheet.cardTransition : presets.sheet.transition}
            className={cn(
              'bw-rail-sheet bw-sheet fixed inset-x-0 bottom-0 max-h-[88vh] flex flex-col rounded-t-[32px] outline-none',
              leading && 'bw-leading-sheet',
              picker && 'bw-picker',
              navAnchor && 'bw-nav-popover',
              dark ? 'dark bg-sheet text-sheet-foreground' : 'bw-sheet-page bg-background text-foreground',
              className,
            )}
            data-state="open"
            style={{ zIndex }}
            {...drag.sheet}
          >
            <AboveButtonHome>
            <div className={cn('shrink-0 px-5 pb-2 flex flex-col gap-3', card && !navAnchor ? 'pt-5' : 'pt-3')} {...drag.handle}>
              {!card && (
                <span className={cn('mx-auto w-10 h-[5px] rounded-full', dark ? 'bg-foreground/85' : 'bg-muted-foreground/55')} />
              )}
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  {overline && <p className="bw-label-sm text-muted-foreground">{overline}</p>}
                  <SheetTitle id={titleId}>{keepHyphenatedWhole(title)}</SheetTitle>
                </div>
                {headerAction}
                <IconButton label={closeLabel} icon={<X />} size="sm" onClick={onClose} />
              </div>
            </div>
            {/* A tab stop, so a long list without buttons scrolls by keyboard too. */}
            <div ref={errorInView} {...scrolls} className="flex-1 overflow-y-auto scroll-pb-4 px-5 pt-3 pb-4" tabIndex={0}>
              {children}
              <AboveButtonSlot />
            </div>
            {footer && (
              <div className="shrink-0 px-5 pt-2" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
                {footer}
              </div>
            )}
            {!footer && <div style={{ height: 'var(--safe-bottom)' }} />}
            </AboveButtonHome>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
  if (!portal || typeof document === 'undefined') {
    return leaveGuard ? (
      <>
        {sheet}
        {guard.sheet}
      </>
    ) : (
      sheet
    );
  }
  return (
    <>
      {open && <span ref={anchorRef} hidden data-bw-sheet-anchor="" />}
      {createPortal(sheet, document.body)}
      {leaveGuard && guard.sheet}
    </>
  );
};
