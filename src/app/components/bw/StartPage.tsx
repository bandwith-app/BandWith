import React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/app/components/ui/utils';
import { useRailLayout } from '@/lib/deviceRegions';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { ChevronRight } from '@/app/components/icons';
import { PageAction } from './PageAction';
import { PaneHead } from './PaneHead';
import { BigDate } from '@/app/components/strong/BigDate';
import { useWordFit, WORD_FIT_STEPS } from './useWordFit';

/**
 * What stands where nothing is open yet: a big title, one line, a card of ways to start, the page's main button.
 * On two columns it is the right one (never empty, never a bare gray sentence); on one column the same component is
 * the empty page itself. It opens nothing by itself.
 */
export interface StartRow {
  /** When two rows can carry the same title (two people of one name). */
  id?: string;
  icon: React.ReactNode;
  title: string;
  line?: string;
  /** Without it the row only tells. */
  onClick?: () => void;
}

export interface StartProps {
  title: string;
  line?: React.ReactNode;
  /** Above the title: a few small words. */
  head?: React.ReactNode;
  /** A gig's day (yyyy-mm-dd): the head of what is open beside a list (PaneHead), the day in dots by the name. */
  date?: string;
  rows?: StartRow[];
  children?: React.ReactNode;
  /** The page's main button. */
  action?: React.ReactNode;
}

/** Two columns side by side: a tablet on its side, a computer, the open iPhone Duo. Not a tablet held upright. */
export function useSideBySide(): boolean {
  const { wide, twoPane, navDock } = useRailLayout();
  const laptop = useLaptopPose();
  return twoPane && !laptop && (!wide || navDock === 'left');
}

export const StartRows: React.FC<{ rows: StartRow[] }> = ({ rows }) => (
  <ul className="flex flex-col rounded-[24px] overflow-hidden bg-card text-card-foreground divide-y divide-border">
    {rows.map((r) => {
      const inside = (
        <>
          <span aria-hidden className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 bg-background/60 [&>svg]:w-5 [&>svg]:h-5">{r.icon}</span>
          <span className="flex flex-col gap-1 flex-1 min-w-0">
            <span className="bw-row-title [font-family:var(--font-display)] font-bold text-[19px] leading-[1.1] tracking-[-0.02em] [overflow-wrap:anywhere]">{r.title}</span>
            {r.line && <span className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">{r.line}</span>}
          </span>
          {r.onClick && <ChevronRight aria-hidden className="w-5 h-5 shrink-0" />}
        </>
      );
      const look = 'w-full min-h-[72px] flex items-center gap-3 px-4 py-3 text-left';
      return (
        <li key={r.id ?? r.title}>
          {r.onClick ? (
            <button type="button" onClick={r.onClick} className={cn(look, 'cursor-pointer hover:bg-foreground/[0.04] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground')}>{inside}</button>
          ) : (
            <div className={look}>{inside}</div>
          )}
        </li>
      );
    })}
  </ul>
);

/** `column`: the right column, with its button at the foot. Otherwise it is part of a page that scrolls. */
export const StartPage: React.FC<StartProps & { column?: boolean }> = ({ title, line, head, date, rows, children, action, column = false }) => {
  const titleRef = React.useRef<HTMLHeadingElement>(null);
  const size = useWordFit(titleRef, column ? WORD_FIT_STEPS.xl : WORD_FIT_STEPS.hub);
  return (
    <div data-start-page className={cn('flex flex-col gap-6 w-full', column && 'flex-1 max-w-2xl mx-auto')}>
      {date ? (
        <PaneHead title={title} facts={line} leading={<BigDate date={date} size={56} plain />} stacks />
      ) : (
        <div className={cn('flex flex-col gap-3', column && 'px-4')} style={column ? { paddingTop: 'calc(var(--safe-top, 0px) + 20px)' } : { paddingTop: 8 }}>
          {head}
          <h2 ref={titleRef} className={cn(column ? 'bw-display-lg' : 'bw-h1', 'text-foreground [overflow-wrap:anywhere]')} style={size ? { fontSize: size } : undefined}>{title}</h2>
          {line && <p className="bw-body-lg text-muted-foreground [overflow-wrap:anywhere]">{line}</p>}
        </div>
      )}
      <div className={cn('flex flex-col gap-6', column && 'flex-1 px-4')}>
        {!!rows?.length && <StartRows rows={rows} />}
        {children}
        {action && (column ? <PageAction>{action}</PageAction> : <div>{action}</div>)}
      </div>
    </div>
  );
};

/** The right column of two, over the page's ground and under everything that is opened there (z 72 and up). */
export const StartColumn: React.FC<StartProps & { testId?: string }> = ({ testId, ...start }) => {
  const side = useSideBySide();
  if (!side) return null;
  return createPortal(
    <div role="region" aria-label={start.title} data-testid={testId} data-bw-pane-empty="" className="bw-pane-start bg-background text-foreground overflow-y-auto overflow-x-hidden">
      <StartPage {...start} column />
    </div>,
    document.body,
  );
};
