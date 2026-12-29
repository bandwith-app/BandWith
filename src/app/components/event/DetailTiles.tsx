import React from 'react';
import { AlertCircle, ArrowUpRight, ChevronDown } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';

/**
 * What an event holds, seen without scrolling (2.0, asked by the owners): each part by name with its
 * one real fact ("Setlist / 11 songs · 38 min"), and one tap opens the whole of it. An arrow down is
 * a part further down this same page. Three in a row on a small phone: a word ("Aufgaben") is never broken.
 */
export const DetailTile: React.FC<{
  label: string;
  /** Null: still being read. */
  value: string | null;
  /** A word more under it. */
  sub?: string;
  /** None: a fact to read, with no arrow. */
  onOpen?: () => void;
  /** Further down the page, instead of a sheet or a page of its own. */
  below?: boolean;
  /** Something is wrong or missing here. */
  warn?: boolean;
  testId?: string;
  /** What a notification lights (`spot()`). */
  spot?: Record<string, unknown>;
  className?: string;
}> = ({ label, value, sub, onOpen, below, warn, testId, spot, className }) => {
  const Arrow = below ? ChevronDown : ArrowUpRight;
  const Box = onOpen ? 'button' : 'div';
  return (
    <Box
      {...spot}
      {...(onOpen ? {
        type: 'button' as const,
        onClick: () => {
          haptic.tap();
          onOpen();
        },
      } : {})}
      data-testid={testId}
      className={cn("@container bg-card text-card-foreground rounded-[16px] min-h-[58px] min-w-0 px-3.5 max-[359px]:px-2.5 py-2.5 flex flex-col justify-start gap-1.5 text-left", onOpen && 'cursor-pointer active:scale-[0.99] motion-reduce:active:scale-100 transition-transform', className)}
    >
      <span className="w-full flex items-start justify-between gap-1.5 @max-[80px]:gap-0.5">
        <span className="bw-label-xs text-muted-foreground min-w-0 [overflow-wrap:anywhere] @max-[80px]:!tracking-[-0.04em]">{label}</span>
        {onOpen && <Arrow className="w-3.5 h-3.5 shrink-0 -mt-0.5 text-muted-foreground in-data-strong:w-[18px] in-data-strong:h-[18px] in-data-strong:-mb-1 in-data-strong:text-foreground @max-[80px]:!w-3.5 @max-[80px]:!h-3.5" aria-hidden />}
      </span>
      <span className={cn('[font-family:var(--font-display)] font-bold text-[17px] leading-[1.1] tracking-[-0.02em] [overflow-wrap:anywhere] @max-[80px]:text-[15px]')}>
        {/* What needs a look says so in words, with the mark beside it: no color of its own. */}
        {warn && <AlertCircle className="inline-block w-4 h-4 mr-1 -mt-0.5 align-middle" aria-hidden />}
        {value ?? '…'}
      </span>
      {sub && <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{sub}</span>}
    </Box>
  );
};

/** Close under the card before it. Two in a row, the first one wide when they are odd; `three`: all in one row (a rehearsal's). */
export const DetailTiles: React.FC<{ three?: boolean; children: React.ReactNode }> = ({ three, children }) => {
  const t = useT();
  return (
    <nav
      aria-label={t('Details')}
      data-testid="detail-tiles"
      className={cn('grid gap-2 -mt-4 first:mt-0 empty:hidden', three ? 'grid-cols-3' : 'grid-cols-2 [&>*:first-child:nth-last-child(odd)]:col-span-2')}
    >
      {children}
    </nav>
  );
};
