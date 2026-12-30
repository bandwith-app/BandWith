import React, { useLayoutEffect, useRef } from 'react';
import { revealRow } from '@/lib/revealRow';
import { AlertCircle, Check, ChevronRight } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { HomeLabel, ROW_TITLE } from '@/app/components/home/HomeLabel';

/**
 * The Band page's building blocks (2.0): a small mono label over one card of rows, the same rows as
 * Home's Band tools and Your turn. A row says what it opens and how it stands today.
 */
export const HubGroup: React.FC<{
  title: string;
  /** What a screen reader calls the section, when it isn't the title. */
  label?: string;
  meta?: string;
  children: React.ReactNode;
  /** Under the card: who can change what isn't theirs. */
  note?: React.ReactNode;
  testId?: string;
}> = ({ title, label, meta, children, note, testId }) => (
  <section aria-label={label ?? title} className="flex flex-col gap-3" data-testid={testId}>
    <HomeLabel meta={meta}>{title}</HomeLabel>
    <ul className="flex flex-col rounded-[24px] overflow-hidden bg-card text-card-foreground divide-y divide-border">{children}</ul>
    {note && <p className="px-1 bw-body-sm text-muted-foreground">{note}</p>}
  </section>
);

export interface HubRowProps {
  icon?: React.ReactNode;
  /** Instead of the icon's tile: a face, a logo. */
  leading?: React.ReactNode;
  title: React.ReactNode;
  line?: React.ReactNode;
  /** A mark before the line: something is wrong or missing, and the line says what. */
  attention?: boolean;
  /** Before the arrow: faces, a "New" badge. */
  trailing?: React.ReactNode;
  /** Faces: whole beside the words, or not at all where the column is narrow (tablet 1024). */
  faces?: React.ReactNode;
  /** Instead of the arrow at the end: a spinner while the tap is being done. */
  arrow?: React.ReactNode;
  /** It is open beside the list. */
  open?: boolean;
  ariaLabel?: string;
  testId?: string;
  onClick?: () => void;
}

export const HubRow: React.FC<HubRowProps> = ({ icon, leading, title, line, attention, trailing, faces, arrow, open, ariaLabel, testId, onClick }) => {
  const row = useRef<HTMLButtonElement>(null);
  // Seen whole when a tap on it opened its page, and only then: what opens by itself (the profile beside the Band
  // list) or is lit again when a page in front closes leaves the list where it is.
  const was = useRef(!!open);
  const tapped = useRef(false);
  useLayoutEffect(() => {
    if (open && !was.current && tapped.current && row.current) revealRow(row.current);
    if (open) tapped.current = false;
    was.current = !!open;
  }, [open]);
  const inside = (
    <>
      {leading ?? (
        <span aria-hidden className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 bg-background/60 dark:bg-black/25 [&>svg]:w-5 [&>svg]:h-5">
          {icon}
        </span>
      )}
      <span className={cn('flex flex-col gap-1', faces ? 'grow shrink-0' : 'flex-1 min-w-0')}>
        <span className={ROW_TITLE}>{title}</span>
        {line && (
          <span className={cn('flex items-baseline gap-2 bw-label-sm', attention ? 'text-foreground' : 'text-muted-foreground')}>
            {attention && <AlertCircle aria-hidden data-attention className="w-4 h-4 shrink-0 -my-0.5 translate-y-[3px]" />}
            <span className="min-w-0 [overflow-wrap:anywhere]">{line}</span>
          </span>
        )}
      </span>
      {faces && (
        <span aria-hidden className="min-w-0 h-8 overflow-hidden flex flex-wrap justify-end" data-testid="row-faces">
          <span className="w-px h-8" />
          <span className="h-8 pr-0.5 shrink-0 flex items-center">{faces}</span>
        </span>
      )}
      {trailing}
      {onClick && (arrow ?? (open ? <Check className="w-5 h-5 shrink-0" aria-hidden /> : <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />))}
    </>
  );
  const box = 'w-full min-w-0 min-h-[72px] flex items-center gap-3 px-4 py-3 text-left text-foreground';
  return (
    <li>
      {onClick ? (
        <button
          ref={row}
          type="button"
          onClick={() => {
            tapped.current = true;
            onClick();
          }}
          aria-label={ariaLabel}
          data-testid={testId}
          data-hub-row
          aria-current={open ? 'true' : undefined}
          className={cn(box, open && 'bw-row-open', 'cursor-pointer transition-colors hover:bg-foreground/[0.04] active:bg-foreground/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring')}
        >
          {inside}
        </button>
      ) : (
        <div className={box} data-testid={testId}>{inside}</div>
      )}
    </li>
  );
};
