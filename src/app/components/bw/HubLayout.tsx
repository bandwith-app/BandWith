import * as React from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useRailLayout } from '@/lib/deviceRegions';
import { Check } from '@/app/components/icons';
import { ContextLine, NavBackButton, SearchField, type ContextTone } from './Screen';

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
 * Phones and the iPhone Duo keep their own layout: `useHubShell()` says
 * whether to use this one.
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
  search?: { value: string; onChange: (value: string) => void; placeholder: string };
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
  /** Caption of the empty detail column (landscape). */
  emptyDetail?: React.ReactNode;
  className?: string;
  'data-testid'?: string;
}

/** Whether this window gets the tablet hub shell, and which layout. */
export function useHubShell(): 'rail' | 'top' | null {
  const { wide, rail, twoPane, navDock } = useRailLayout();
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
  emptyDetail,
  className,
  'data-testid': testId,
}) => {
  const t = useT();
  const mode = useHubShell() ?? 'top';
  const rail = mode === 'rail';

  const tabList = tabs && tabs.length > 1 && (
    <div
      role="tablist"
      aria-label={title}
      className={rail ? 'flex flex-col gap-1' : 'flex gap-2 overflow-x-auto [scrollbar-width:none] border-b border-border'}
    >
      {tabs.map((x) => (
        <TabButton key={x.key} tab={x} selected={x.key === tab} vertical={rail} onClick={() => onTab?.(x.key)} />
      ))}
    </div>
  );
  const searchField = search && (
    <SearchField value={search.value} onChange={search.onChange} placeholder={search.placeholder} label={search.placeholder} />
  );
  const heading = (
    <div className="flex flex-col gap-2">
      {overline && <span className="bw-label-sm text-muted-foreground">{overline}</span>}
      <h1 className="bw-display break-words">{title}</h1>
      {context && <ContextLine tone={contextTone}>{context}</ContextLine>}
    </div>
  );
  const topRow = (
    <div className="flex items-center justify-between gap-3">
      <NavBackButton onClick={onBack} label={backLabel} />
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      data-bw-hub-shell={mode}
      data-testid={testId}
      className={cn(
        'bw-hub-shell fixed inset-0 z-[70] bg-background text-foreground',
        rail ? 'flex overflow-hidden' : 'flex flex-col overflow-y-auto overflow-x-hidden',
        className,
      )}
    >
      {rail ? (
        <>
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
          <section
            aria-label={title}
            className="bw-hub-list shrink-0 flex flex-col gap-3 px-4 overflow-y-auto overflow-x-hidden border-l border-border"
            style={{
              width: 'var(--bw-hub-list-w)',
              paddingTop: 'calc(var(--safe-top, 0px) + 20px)',
              paddingBottom: 'var(--bw-nav-clear)',
            }}
          >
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
          <div className="px-4 flex flex-col gap-4" style={{ paddingTop: 'calc(var(--safe-top, 0px) + 12px)' }}>
            {topRow}
            {heading}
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
                onClick={onCloseDetail}
                className="bw-hub-scrim fixed inset-0 z-[104] bg-black/50 cursor-default"
              />,
              document.body,
            )}
        </>
      )}
    </motion.div>
  );
};
