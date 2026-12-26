import * as React from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useRailLayout } from '@/lib/deviceRegions';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { Check } from '@/app/components/icons';
import { useWordFit, WORD_FIT_STEPS } from './useWordFit';
import { ContextLine, NavBackButton, SearchField, SectionBack, useCollapsingHeader, type ContextTone } from './Screen';

/**
 * Part U · U1.5 hub shell on a tablet (designs a/17 a/18 a/20 a/21).
 *
 * - Landscape, two panes (`data-bw-hub-shell="rail"`): a rail with the title,
 *   context line, search, vertical tabs with counts, filters, stats and ONE
 *   primary at its foot; the list beside it; the detail beside the list
 *   (a `.bw-pane-detail` the page opens, placed there by tablet.css).
 * - Portrait (`"top"`): the header, tabs across the top, the list full width,
 *   the primary pinned at the bottom; the detail slides over from the right
 *   with the hub dimmed behind it.
 *
 * - iPhone Duo book (`"book"`, designs a/19 a/23): the leading page holds
 *   the header, search with the primary beside it, the tabs and the list;
 *   the detail is the trailing page (duo-panes / index.css place it).
 *
 * Never more than two columns (12-20 case 2): in landscape, while a detail is
 * open the rail folds away and "← {title}" over the list closes the detail.
 * Another tab closes the detail of the tab before (case 14).
 *
 * Phones, the closed Duo and its laptop pose keep their own layout:
 * `useHubShell()` says whether to use this one.
 */

export interface HubTab {
  key: string;
  label: string;
  icon?: React.ReactNode;
  count?: number;
}

export interface HubLayoutProps {
  title: string;
  overline?: React.ReactNode;
  context?: React.ReactNode;
  contextTone?: ContextTone;
  onBack: () => void;
  /** The Back button's name, when the hub's own screens need it told apart (Contracts: "Go back"). */
  backLabel?: string;
  /** Header controls (help, Options). */
  actions?: React.ReactNode;
  /** Whose the page is, over everything it decides (tabs, search, filters). Not in the rail: it folds away. */
  lead?: React.ReactNode;
  search?: { value: string; onChange: (value: string) => void; placeholder: string; /** What it searches, when the placeholder says less. */ label?: string };
  tabs?: HubTab[];
  tab?: string;
  onTab?: (key: string) => void;
  /** Filters, stats, cards: under the tabs in the rail, above the list in portrait. */
  extra?: React.ReactNode;
  /** The screen's one primary action. */
  primary?: React.ReactNode;
  /** A small heading over the list column (landscape). */
  listLabel?: React.ReactNode;
  /** The list. */
  children: React.ReactNode;
  /** A detail is open beside the list / over it. */
  detailOpen?: boolean;
  onCloseDetail?: () => void;
  /**
   * Another tab closes the open detail first (default). A page whose detail
   * may hold unsaved changes passes false and closes it itself, guarded.
   */
  closeDetailOnTab?: boolean;
  /**
   * With the rail folded away (landscape, a detail open): what stays in reach
   * over the list. `action` sits beside "← {title}", `tools` (search, filters) under it.
   */
  folded?: { action?: React.ReactNode; tools?: React.ReactNode };
  /** Caption of the empty detail column (landscape). */
  emptyDetail?: React.ReactNode;
  className?: string;
  'data-testid'?: string;
}

/** Whether this window gets the hub shell, and which layout. */
export function useHubShell(): 'rail' | 'top' | 'book' | null {
  const { wide, rail, twoPane, navDock } = useRailLayout();
  const laptop = useLaptopPose();
  // The open Duo held like a book: two pages beside DuoRail.
  if (rail && twoPane && !wide) return laptop ? null : 'book';
  if (!wide || rail) return null;
  return twoPane && navDock === 'left' ? 'rail' : 'top';
}

const TabButton: React.FC<{ tab: HubTab; selected: boolean; vertical: boolean; onClick: () => void }> = ({
  tab,
  selected,
  vertical,
  onClick,
}) =>
  vertical ? (
    // Rail tab (a/17): a 52 px row, the selected one inverse with a check.
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        'w-full min-h-[52px] px-4 rounded-[18px] flex items-center gap-3 text-left transition-colors cursor-pointer',
        'outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-foreground hover:bg-foreground/[0.06]',
      )}
    >
      {tab.icon && <span className="w-5 h-5 shrink-0 flex items-center justify-center [&_svg]:w-5 [&_svg]:h-5" aria-hidden>{tab.icon}</span>}
      <span className="flex-1 min-w-0 truncate bw-body-lg">{tab.label}</span>
      {tab.count !== undefined && <span className="font-mono text-[13px] tabular-nums">{tab.count}</span>}
      {selected && <Check className="w-4 h-4 shrink-0" aria-hidden />}
    </button>
  ) : (
    // Top tab (a/18, a/21): mono label · count, the selected one underlined with a check.
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        'shrink-0 min-h-11 px-3 flex items-center gap-1.5 border-b-2 font-mono uppercase text-[12px] tracking-[0.06em] whitespace-nowrap cursor-pointer',
        'outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
      )}
    >
      {selected && <Check className="w-3.5 h-3.5" aria-hidden />}
      {tab.label}
      {tab.count !== undefined && <span className="tabular-nums">· {tab.count}</span>}
    </button>
  );

export const HubLayout: React.FC<HubLayoutProps> = ({
  title,
  overline,
  context,
  contextTone,
  onBack,
  backLabel,
  actions,
  lead,
  search,
  tabs,
  tab,
  onTab,
  extra,
  primary,
  listLabel,
  children,
  detailOpen = false,
  onCloseDetail,
  closeDetailOnTab = true,
  folded: whenFolded,
  emptyDetail,
  className,
  'data-testid': testId,
}) => {
  const t = useT();
  const mode = useHubShell() ?? 'top';
  const rail = mode === 'rail';
  const book = mode === 'book';
  // Landscape with a detail open: list | detail, the rail folded away.
  const folded = rail && detailOpen;
  const pickTab = (key: string) => {
    if (key !== tab && detailOpen && closeDetailOnTab) onCloseDetail?.();
    onTab?.(key);
  };

  const tabList = tabs && tabs.length > 1 && (
    <div
      role="tablist"
      aria-label={title}
      className={rail ? 'flex flex-col gap-1' : 'flex gap-2 overflow-x-auto [scrollbar-width:none] border-b border-border'}
    >
      {tabs.map((x) => (
        <TabButton key={x.key} tab={x} selected={x.key === tab} vertical={rail} onClick={() => pickTab(x.key)} />
      ))}
    </div>
  );
  const searchField = search && (
    // On the Duo book the search stays on the page beside the primary
    // (a/19, a/23), not in DuoRail.
    <SearchField value={search.value} onChange={search.onChange} placeholder={search.placeholder} label={search.label ?? search.placeholder} inline={book} />
  );
  // The rail is ~210 px on an iPad and the Duo's pages are narrow too: the
  // title steps down until its longest word fits ("REPERTOIR / E", 11-29).
  // One column (iPad upright, the Duo's page): the top row stays, and takes the name once the title has gone under it, as on the phone.
  const { rowRef, titleRef, collapsed } = useCollapsingHeader(!rail);
  const titleSize = useWordFit(titleRef, WORD_FIT_STEPS.hub);
  const heading = (
    <div className="flex flex-col gap-2">
      {overline && <span className="bw-label-sm text-muted-foreground">{overline}</span>}
      <h1 ref={titleRef} className="bw-display break-words" style={titleSize ? { fontSize: titleSize } : undefined}>
        {title}
      </h1>
      {context && <ContextLine tone={contextTone}>{context}</ContextLine>}
    </div>
  );
  const topRow = (
    <div className="flex items-center justify-between gap-3">
      <NavBackButton onClick={onBack} label={backLabel} />
      {!rail && (
        <span aria-hidden className={cn('flex-1 min-w-0 truncate bw-h3 transition-opacity duration-150', collapsed ? 'opacity-100' : 'opacity-0')}>
          {title}
        </span>
      )}
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
  const pinnedRow = (
    <div ref={rowRef} className="bw-hub-top shrink-0 sticky top-0 z-20 px-4 pb-2 bg-background" style={{ paddingTop: 'calc(var(--safe-top, 0px) + 12px)' }}>
      {topRow}
    </div>
  );

  if (book) {
    return (
      <>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          data-bw-hub-shell="book"
          data-testid={testId}
          // .bw-pane-hub: the leading page (index.css), never across the fold.
          className={cn('bw-hub-shell bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden', className)}
        >
          {pinnedRow}
          <div className="px-4 pt-2 flex flex-col gap-4">
            {heading}
            {lead}
            {(searchField || primary) && (
              // Search with the one primary beside it (a/19 a/23).
              <div className="flex items-center gap-3">
                {searchField && <div className="flex-1 min-w-0">{searchField}</div>}
                {primary && <div className={cn('bw-hub-book-primary', searchField ? 'shrink-0' : 'flex-1')}>{primary}</div>}
              </div>
            )}
            {tabList}
            {extra}
          </div>
          <section aria-label={title} className="bw-hub-list flex-1 flex flex-col gap-3 px-4 pt-4" style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 24px)' }}>
            {children}
          </section>
        </motion.div>
        {/* The trailing page while nothing is open there. */}
        {!detailOpen &&
          createPortal(
            <div className="bw-hub-book-empty fixed z-[6] bg-background text-foreground flex items-end px-8">
              <div className="flex flex-col gap-2">
                <span className="bw-label-sm text-muted-foreground">{title}</span>
                <p className="bw-h2 text-muted-foreground">{emptyDetail ?? t('Details open on this side.')}</p>
              </div>
            </div>,
            document.body,
          )}
      </>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      data-bw-hub-shell={mode}
      data-bw-hub-folded={folded ? '' : undefined}
      data-testid={testId}
      className={cn(
        'bw-hub-shell fixed inset-0 z-[70] bg-background text-foreground',
        rail ? 'flex overflow-hidden' : 'flex flex-col overflow-y-auto overflow-x-hidden',
        className,
      )}
    >
      {rail ? (
        <>
          {!folded && (
          <aside
            className="bw-hub-rail shrink-0 flex flex-col gap-5 px-5 overflow-y-auto overflow-x-hidden [scrollbar-width:none]"
            style={{
              width: 'var(--bw-hub-rail-w)',
              paddingTop: 'calc(var(--safe-top, 0px) + 12px)',
              paddingBottom: 'var(--bw-nav-clear)',
            }}
          >
            {topRow}
            {heading}
            {searchField}
            {tabList}
            {extra}
            {primary && <div className="mt-auto pt-2">{primary}</div>}
          </aside>
          )}
          <section
            aria-label={title}
            className={cn('bw-hub-list shrink-0 flex flex-col gap-3 px-4 overflow-y-auto overflow-x-hidden', !folded && 'border-l border-border')}
            style={{
              width: 'var(--bw-hub-list-w)',
              paddingTop: 'calc(var(--safe-top, 0px) + 20px)',
              paddingBottom: 'var(--bw-nav-clear)',
            }}
          >
            {folded && onCloseDetail && (
              <div className="shrink-0 flex items-center justify-between gap-3">
                <SectionBack label={title} onClick={onCloseDetail} />
                {whenFolded?.action}
              </div>
            )}
            {/* shrink-0: a long list would squeeze a row that scrolls sideways flat. */}
            {folded && whenFolded?.tools && <div className="shrink-0 flex flex-col gap-3">{whenFolded.tools}</div>}
            {listLabel && <div className="bw-label-sm text-muted-foreground px-1">{listLabel}</div>}
            {children}
          </section>
          <div className="bw-hub-detail-slot flex-1 min-w-0 border-l border-border flex items-end px-8" style={{ paddingBottom: 'calc(var(--bw-nav-clear) + 24px)' }}>
            {!detailOpen && (
              <div className="flex flex-col gap-2">
                <span className="bw-label-sm text-muted-foreground">{title}</span>
                <p className="bw-h2 text-muted-foreground">{emptyDetail ?? t('Details open on this side.')}</p>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {pinnedRow}
          <div className="px-4 pt-2 flex flex-col gap-4">
            {heading}
            {lead}
            {tabList}
            {searchField}
            {extra}
          </div>
          <section aria-label={title} className="bw-hub-list flex-1 flex flex-col gap-3 px-4 pt-4 pb-6">
            {children}
          </section>
          {primary && (
            <div className="bw-sticky-cta sticky bottom-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
              {primary}
            </div>
          )}
          {/* The detail slides over from the right; the hub and the tab bar dim
              behind it (a/18 a/21). On <body>, like the detail: inside this
              z-70 screen the scrim stayed under the bar (z-103). */}
          {detailOpen &&
            createPortal(
              <button
                type="button"
                aria-label={t('Close')}
                tabIndex={-1}
                onClick={(e) => {
                  // Owner 12-18: a tap on the dimmed tab bar or on another
                  // row of the list goes where it was aimed at once, instead
                  // of only closing the detail and needing a second tap.
                  const under = elementUnderScrim(e.currentTarget, e.clientX, e.clientY);
                  onCloseDetail?.();
                  under?.click();
                }}
                className="bw-hub-scrim fixed inset-0 z-[104] bg-black/50 cursor-default"
              />,
              document.body,
            )}
        </>
      )}
    </motion.div>
  );
};

/**
 * The tab or list row under the slide-over's scrim at (x, y), if any: the
 * controls a tap there was meant for (the tab bar, the hub's own list).
 */
export function elementUnderScrim(scrim: HTMLElement, x: number, y: number): HTMLElement | null {
  const prev = scrim.style.pointerEvents;
  scrim.style.pointerEvents = 'none';
  let hit: Element | null = null;
  try {
    hit = document.elementFromPoint(x, y);
  } finally {
    scrim.style.pointerEvents = prev;
  }
  const target = hit?.closest<HTMLElement>('button, a[href], [role="button"], [role="tab"]') ?? null;
  if (!target || target === scrim) return null;
  // The row whose detail is open: the tap closes it, as before.
  if (target.getAttribute('aria-current') === 'true' || target.getAttribute('aria-selected') === 'true') return null;
  return target.closest('.bw-nav-bar, .bw-hub-list') ? target : null;
}
