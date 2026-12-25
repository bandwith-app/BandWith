import React, { useId, useState } from 'react';
import { ChevronDown } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';

/**
 * 2.0: a part of a page folded to one row, its name and what it holds now
 * ("Prices / $4,700 · deposit 30%"); a tap opens it in place. Its content stays
 * mounted once opened, so what was typed there is never lost by folding it.
 */
export const FoldCard: React.FC<{
  title: string;
  /** What it holds now, in one line: never "tap to open". */
  summary?: React.ReactNode;
  /** The other way round, as the rows of a form: its name small, this big (`side`: on the right). */
  value?: React.ReactNode;
  side?: React.ReactNode;
  /** Controlled; left out, it opens and closes by itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: boolean;
  /** A row of a bigger card: no card of its own. */
  bare?: boolean;
  testId?: string;
  children: React.ReactNode;
}> = ({ title, summary, value, side, open: controlled, onOpenChange, defaultOpen = false, bare, testId, children }) => {
  const [own, setOwn] = useState(defaultOpen);
  const open = controlled ?? own;
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);
  const bodyId = useId();
  return (
    <section className={cn(!bare && 'rounded-[24px] bg-card text-card-foreground')} data-testid={testId}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => {
            setOwn(!open);
            onOpenChange?.(!open);
          }}
          className="w-full min-h-[64px] px-4 py-3 flex items-center gap-3 text-left cursor-pointer rounded-[24px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground"
        >
          <span className="flex-1 min-w-0 flex flex-col gap-1">
            <span className={value ? 'bw-label-sm text-muted-foreground' : ROW_TITLE}>{title}</span>
            {value && <span className={ROW_TITLE}>{value}</span>}
            {summary && <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{summary}</span>}
          </span>
          {side && <span className="shrink-0 bw-label-md tabular-nums">{side}</span>}
          <ChevronDown className={cn('w-5 h-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
        </button>
      </h3>
      <div id={bodyId} hidden={!open} className="px-4 pb-4 pt-1 flex flex-col gap-3 [&[hidden]]:hidden">
        {seen && children}
      </div>
    </section>
  );
};
