import * as React from 'react';
import { leftScroll } from '@/app/nav/leftOpen';
import type { HubId } from '@/app/nav/navModel';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { runGuarded } from '@/lib/unsavedGuard';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useRailLayout } from '@/lib/deviceRegions';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { useHubInFront, useHubWaits } from '@/lib/restingPane';
import { useNavOptional } from '@/app/nav/useNav';
import { watchSize } from '@/lib/watchSize';
import { SkeletonRows } from '@/app/components/ui/EmptyState';
import { StartPage, type StartProps } from './StartPage';
import { LoadFailed } from './LoadFailed';
import { SaidBeside } from './saidBeside';
import { SegmentedTabs } from './SegmentedTabs';
import { useWordFit, WORD_FIT_STEPS } from './useWordFit';
import { ContextLine, NavBackButton, SearchField, HeadName, useCollapsingHeader, type ContextTone } from './Screen';

/**
 * Part U · U1.5 hub shell: Members, Repertoire, Gear, Contracts & docs.
 *
 * - Tablet on its side and computer (`data-bw-hub-shell="rail"`): two columns, always (owner, Dec 27).
 *   On the left the app's own list column (tabletListWidth, so the line between the two stands where it
 *   does on Home, Calendar, Chat and Band). The list is what it is for, so its head is short: whose it is
 *   in Back's row, the title, the tabs, the search, one row of filters. Title, tabs and filters go up with
 *   the list, the search stays; the totals are at the list's end, the one action at its foot. On the right the row that is open, and one is open from the
 *   start (restingPane.ts): never an empty half, never a third column, and nothing moves when another
 *   row is tapped. With nothing to open (an empty list) the list keeps its column and the right one says what to
 *   start (StartPage.tsx), with the page's one action.
 * - Tablet upright (`"top"`): the same column, as wide as the window; the detail slides over from the
 *   right with the hub dimmed behind it.
 * - iPhone Duo book (`"book"`, designs a/19 a/23): the leading page holds the header, search with the
 *   primary beside it, the tabs and the list; the detail is the trailing page (duo-panes / index.css).
 *
 * Another tab closes the detail of the tab before (12-20 case 14).
 *
 * Phones, the closed Duo and its laptop pose keep their own layout:
 * `useHubShell()` says whether to use this one.
 */

export interface HubTab {
  key: string;
  label: string;
  count?: number;
}

export interface HubLayoutProps {
  /** The page's place in the navigation: back on it, the list is where it was left (leftOpen.ts). */
  hub: HubId;
  title: string;
  overline?: React.ReactNode;
  /** The page's totals: under the title; on two columns at the end of the list. */
  context?: React.ReactNode;
  contextTone?: ContextTone;
  onBack: () => void;
  /** The Back button's name, when the hub's own screens need it told apart (Contracts: "Go back"). */
  backLabel?: string;
  /** Header controls (help, Options). */
  actions?: React.ReactNode;
  /** Whose the page is, over everything it decides (tabs, search, filters). */
  lead?: React.ReactNode;
  /** The same choice as one button in Back's row, on two columns: `lead` there costs a row of the list. */
  place?: React.ReactNode;
  search?: { value: string; onChange: (value: string) => void; placeholder: string; /** What it searches, when the placeholder says less. */ label?: string };
  tabs?: HubTab[];
  tab?: string;
  onTab?: (key: string) => void;
  /** Filters, stats, cards: above the list. */
  extra?: React.ReactNode;
  /**
   * The screen's one action, at the foot of the list. On two columns the next step is on the page
   * beside, so adding one more is outlined there: one lime button on a page.
   */
  primary?: (variant: 'primary' | 'outline') => React.ReactNode;
  /** The list. */
  children: React.ReactNode;
  /** A detail is open beside the list / over it. On two columns also the one that opened by itself. */
  detailOpen?: boolean;
  /** Two columns: the list is still being read, so what opens beside it isn't known yet. */
  waiting?: boolean;
  /** `goingOn`: a row, a tab or the bar was tapped through the dimmed list, and is pressed next. */
  onCloseDetail?: (goingOn?: boolean) => void;
  /**
   * Another tab closes the open detail first (default). A page whose detail
   * may hold unsaved changes passes false and closes it itself, guarded.
   */
  closeDetailOnTab?: boolean;
  /**
   * Two columns, nothing to open: what stands on the right. The title is the page's unless said, the action is
   * `primary`, which is then there and not at the list's foot.
   */
  start?: Partial<StartProps> & {
    testId?: string;
    /** The list is empty, or couldn't be read: said on the right only, the list stays quiet (saidBeside.ts). */
    empty?: boolean;
    /** `quiet`: other sentences of the list about the same failed read. */
    failed?: { message: string; quiet?: string[]; onRetry?: () => void; retrying?: boolean; noSignal?: string };
  };
  /** The one sentence there, without `start`. */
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

/**
 * Two columns: the search stays under Back's row while the rest of the head goes up with the list. Back's row has
 * the height its words need, so it is measured; what is reached with the keyboard stops under the two, over the
 * button at the foot. Where they would take more than a third of the page (the largest text) the search goes too.
 */
function useSearchUnder(on: boolean, rowRef: React.RefObject<HTMLDivElement | null>, searching: boolean) {
  const columnRef = React.useRef<HTMLDivElement>(null);
  const searchRef = React.useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = React.useState(true);
  React.useLayoutEffect(() => {
    const [column, row] = [columnRef.current, rowRef.current];
    if (!on || !column || !row) return;
    const check = () => {
      const [top, search] = [row.offsetHeight, searchRef.current?.offsetHeight ?? 0];
      const fits = top + search <= Math.max(140, column.clientHeight / 3);
      setPinned(fits);
      column.style.setProperty('--bw-hub-row', `${top}px`);
      column.style.scrollPaddingTop = `${top + (fits ? search : 0) + 8}px`;
      column.style.scrollPaddingBottom = '96px';
    };
    return watchSize([row, column, searchRef.current], check);
  }, [on, rowRef, searching]);
  return { columnRef, searchRef, pinned };
}

/** Up and Down go from row to row (`data-hub-row`) for a keyboard; Enter opens the row, Tab still goes everywhere. */
export function moveInList(e: React.KeyboardEvent<HTMLElement>) {
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
  // (A part kept across layouts, keptPart.tsx, sends its keys here too: only when it is in the list.)
  const list = e.currentTarget.closest('.bw-hub-list');
  if (!list) return;
  const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-hub-row]'));
  const at = rows.indexOf(e.target as HTMLElement);
  const to = at < 0 ? undefined : rows[at + (e.key === 'ArrowDown' ? 1 : -1)];
  if (!to) return;
  e.preventDefault();
  to.focus();
}

export const HubLayout: React.FC<HubLayoutProps> = ({
  hub,
  title,
  overline,
  context,
  contextTone,
  onBack,
  backLabel,
  actions,
  lead,
  place,
  search,
  tabs,
  tab,
  onTab,
  extra,
  primary,
  children,
  detailOpen = false,
  waiting = false,
  onCloseDetail,
  closeDetailOnTab = true,
  start,
  emptyDetail,
  className,
  'data-testid': testId,
}) => {
  const t = useT();
  const mode = useHubShell() ?? 'top';
  const rail = mode === 'rail';
  const book = mode === 'book';
  const inFront = useHubInFront();
  const nav = useNavOptional();
  /** Upright: a gig or a chat opened since stands over the page and what it has open. */
  const covered = useHubWaits(hub);
  const scrolls = leftScroll(hub, `list ${tab ?? ''}`);
  /** Two columns with nothing on the right: it says what to start. */
  const nothing = (rail || book) && !detailOpen && !waiting && !inFront;
  /** Two columns: the next step is on the page beside, so the list's own button is outlined. */
  const two = (rail || book) && !nothing;
  const pickTab = (key: string) => {
    if (key !== tab && detailOpen && closeDetailOnTab) onCloseDetail?.();
    onTab?.(key);
  };

  const tabList = tabs && tabs.length > 1 && (
    <SegmentedTabs variant="fit" label={title} value={tab ?? tabs[0].key} onChange={pickTab} tabs={tabs.map((x) => ({ value: x.key, label: x.label, count: x.count }))} />
  );
  const searchField = search && (
    // On the Duo book the search stays on the page beside the primary
    // (a/19, a/23), not in DuoRail.
    <SearchField value={search.value} onChange={search.onChange} placeholder={search.placeholder} label={search.label ?? search.placeholder} shortHint={t('Search')} inline={book} />
  );
  // The title steps down until its longest word fits the column ("REPERTOIR / E", 11-29). The top row
  // stays, and takes the name once the title has gone under it, as on the phone.
  const { rowRef, titleRef, collapsed } = useCollapsingHeader(true, mode);
  const titleSize = useWordFit(titleRef, WORD_FIT_STEPS.hub);
  const { columnRef, searchRef, pinned } = useSearchUnder(rail, rowRef, !!search);
  const heading = (
    <div className="flex flex-col gap-2">
      {!rail && overline && <span className="bw-label-sm text-muted-foreground">{overline}</span>}
      <h1 ref={titleRef} className="bw-display break-words" style={titleSize ? { fontSize: titleSize } : undefined}>
        {title}
      </h1>
      {!rail && context && <ContextLine tone={contextTone}>{context}</ContextLine>}
    </div>
  );
  const topRow = (
    <div className="flex items-center justify-between gap-3">
      {/* On two columns what stands beside may hold something typed: it asks first, as from the bar. */}
      <NavBackButton onClick={() => runGuarded(onBack)} label={backLabel} />
      {rail ? (
        // Whose it is; the page's name once the big one has gone under this row.
        <div className="flex-1 min-w-0 grid items-center [&>*]:[grid-area:1/1]">
          <HeadName shown={collapsed}>{title}</HeadName>
          <div data-hub-whose className={cn('min-w-0 flex', collapsed && 'invisible')}>
            {place ?? (overline && <span className="bw-label-sm text-muted-foreground min-w-0 [overflow-wrap:anywhere]">{overline}</span>)}
          </div>
        </div>
      ) : (
        <HeadName shown={collapsed}>{title}</HeadName>
      )}
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
  const pinnedRow = (
    <div ref={rowRef} className="bw-hub-top shrink-0 sticky top-0 z-20 px-4 pb-2 bg-background" style={{ paddingTop: 'calc(var(--safe-top, 0px) + 12px)' }}>
      {topRow}
    </div>
  );

  const said: unknown[] = !nothing ? []
    : start?.failed ? [start.failed.message, ...(start.failed.quiet ?? [])]
      : start?.empty ? [start.title, start.line] : [];
  const startPage = nothing && (
    <div data-testid={start?.testId} data-start-slot className="flex-1 min-h-0 flex flex-col">
      <StartPage column {...start} title={start?.title ?? title} line={start?.line ?? emptyDetail} action={primary?.('primary')}>
        {start?.failed ? <LoadFailed {...start.failed} /> : start?.children}
      </StartPage>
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
          {...scrolls}
          data-testid={testId}
          // .bw-pane-hub: the leading page (index.css), never across the fold.
          className={cn('bw-hub-shell bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden', className)}
        >
          {pinnedRow}
          <div className="px-4 pt-2 flex flex-col gap-4">
            {heading}
            {lead}
            {(searchField || (primary && !nothing)) && (
              // Search with the one primary beside it (a/19 a/23); on its own line where a long button would cut even "Rechercher".
              <div data-hub-find className="flex flex-wrap items-center gap-3">
                {searchField && <div className="flex-[999_1_10.5rem] min-w-0">{searchField}</div>}
                {primary && !nothing && <div className={cn('bw-hub-book-primary', searchField ? 'flex-[1_0_auto] max-w-full' : 'flex-1')}>{primary(two ? 'outline' : 'primary')}</div>}
              </div>
            )}
            {tabList}
            {extra}
          </div>
          <section aria-label={title} onKeyDown={moveInList} className="bw-hub-list flex-1 flex flex-col gap-3 px-4 pt-4" style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 24px)' }}>
            <SaidBeside.Provider value={said}>{children}</SaidBeside.Provider>
          </section>
        </motion.div>
        {/* The trailing page while nothing is open there. */}
        {!detailOpen &&
          createPortal(
            <div className="bw-hub-book-empty fixed z-[6] bg-background text-foreground overflow-y-auto overflow-x-hidden">
              {waiting ? <div className="w-full px-4 pt-20"><SkeletonRows look="cards" /></div> : startPage}
            </div>,
            document.body,
          )}
      </>
    );
  }

  const column = (
    <>
      {pinnedRow}
      {rail ? (
        <>
          <div className="shrink-0 px-4 pt-1 flex flex-col gap-3">
            {heading}
            {!place && lead}
            {tabList}
          </div>
          {searchField && (
            <div ref={searchRef} data-hub-search className={cn('shrink-0 px-4 pt-3 bg-background', pinned && 'sticky z-[19] pb-1 -mb-1')} style={pinned ? { top: 'calc(var(--bw-hub-row, 64px) - 8px)' } : undefined}>
              {searchField}
            </div>
          )}
          {extra && <div className="shrink-0 px-4 pt-3 flex flex-col gap-3 empty:hidden">{extra}</div>}
        </>
      ) : (
        <div className="shrink-0 px-4 pt-2 flex flex-col gap-4">
          {heading}
          {lead}
          {tabList}
          {searchField}
          {extra}
        </div>
      )}
      <section aria-label={title} onKeyDown={moveInList} className={cn('bw-hub-list flex-1 flex flex-col gap-3 px-4 pb-6', rail ? 'pt-3' : 'pt-4')}>
        <SaidBeside.Provider value={said}>{children}</SaidBeside.Provider>
        {rail && context && (
          <div data-testid="hub-total" className="pt-2">
            <ContextLine tone={contextTone}>{context}</ContextLine>
          </div>
        )}
      </section>
      {primary && !(rail && nothing) && (
        <div className="bw-sticky-cta shrink-0 sticky bottom-0 z-[19] px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          {primary(two ? 'outline' : 'primary')}
        </div>
      )}
    </>
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      data-bw-hub-shell={mode}
      {...(rail ? {} : scrolls)}
      data-testid={testId}
      className={cn(
        'bw-hub-shell fixed inset-0 z-[70] bg-background text-foreground flex',
        rail ? 'overflow-hidden' : 'flex-col overflow-y-auto overflow-x-hidden',
        className,
      )}
    >
      {rail ? (
        <>
          <div ref={columnRef} {...scrolls} className="bw-hub-column shrink-0 flex flex-col overflow-y-auto overflow-x-hidden">{column}</div>
          <div className="bw-hub-detail-slot flex-1 min-w-0 flex flex-col overflow-y-auto overflow-x-hidden" aria-hidden={nothing ? undefined : true}>
            {startPage}
            {waiting && !detailOpen && !inFront && (
              <div className="px-4 pt-20">
                <SkeletonRows look="cards" />
              </div>
            )}
          </div>
        </>
      ) : (
        column
      )}
      {/* The detail slides over from the right; the hub and the tab bar dim
          behind it (a/18 a/21). On <body>, like the detail: inside this
          z-70 screen the scrim stayed under the bar (z-103). */}
      {!rail && (detailOpen || (covered && nav?.top.detail?.id === 'chat')) &&
        createPortal(
          <button
            type="button"
            aria-label={t('Close')}
            tabIndex={-1}
            onClick={(e) => {
              // It is in front, not what the page has open: that one stays, and the tap goes back to it.
              if (covered) return runGuarded(() => nav?.back());
              // Owner 12-18: a tap on the dimmed tab bar or on another
              // row of the list goes where it was aimed at once, instead
              // of only closing the detail and needing a second tap.
              // What does something (Send, Mark as signed, Delete) is never pressed through it.
              const under = elementUnderScrim(e.currentTarget, e.clientX, e.clientY);
              onCloseDetail?.(!!under);
              under?.click();
            }}
            className="bw-hub-scrim fixed inset-0 z-[104] bg-black/50 cursor-default"
          />,
          document.body,
        )}
    </motion.div>
  );
};

/**
 * The tab or list row under the slide-over's scrim at (x, y), if any: what a tap there may
 * open (the tab bar, the hub's tabs, a row of its list). A button that acts at once (a row's Send,
 * Mark as signed, its "…") is not one: the tap only closes the detail, or it sent a contract behind
 * the question about what was typed.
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
  return target.closest('.bw-nav-bar') || (target.matches('[role="tab"]') && target.closest('.bw-hub-shell, .bw-hub-list')) || (target.matches('[data-hub-row]') && target.closest('.bw-hub-list')) ? target : null;
}
