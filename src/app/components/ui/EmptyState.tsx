import React from 'react';
import { SaidBeside } from '@/app/components/bw/saidBeside';
import { motion } from 'motion/react';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from './utils';
import { presets } from '@/styles/motion';
import { useT } from '@/lib/i18n';

export interface EmptyStateProps {
  /** What goes here, in a few words ("No kits yet"). Without it, `children` is one calm sentence. */
  title?: React.ReactNode;
  /** One sentence: what it is for, or what to do. */
  children?: React.ReactNode;
  /**
   * Quiet ways on, outlined ("Clear" for a search with no match, "Import a list"). The one next step is not here:
   * it is the page's main button, at its bottom (PageAction).
   */
  actions?: { label: React.ReactNode; onClick: () => void; icon?: React.ReactNode; loading?: boolean; spoken?: string }[];
  /** On a dark sheet: its own ink and card. */
  sheet?: boolean;
  /** Inside a card already, or a list with no card: the words alone. */
  bare?: boolean;
  /** `line`: Home's "Nothing needs you right now", under its own title. */
  variant?: 'card' | 'line';
  className?: string;
  'data-testid'?: string;
}

/**
 * Nothing here yet (2.0): the one look of an empty page, list or part of a page. Words from the left, on the card a row
 * would be on, no picture. With a `title` it is a page or its whole list; without, a part of a page.
 *   <EmptyState title="No kits yet">Bundle the gear you take.</EmptyState>
 *   <EmptyState>Nothing for you right now.</EmptyState>
 */
export const EmptyState: React.FC<EmptyStateProps> = ({ title, children, actions, sheet = false, bare = false, variant = 'card', className, ...rest }) => {
  // Said, with its action, by the right column of two.
  const beside = React.useContext(SaidBeside);
  if ((!!title && beside.includes(title)) || (typeof children === 'string' && beside.includes(children))) return null;
  if (variant === 'line') {
    return (
      <motion.p {...presets.content} className={cn('bw-body-md text-muted-foreground py-2', className)} role="status">
        {title ?? children}
      </motion.p>
    );
  }
  const quiet = sheet ? 'text-sheet-foreground/75' : 'text-muted-foreground';
  return (
    <div
      data-empty-state={title ? 'page' : 'part'}
      data-testid={rest['data-testid']}
      className={cn('flex flex-col text-left', title ? 'gap-5' : 'gap-4', !bare && ['rounded-[24px]', sheet ? 'bg-sheet-foreground/[0.08]' : 'bg-card', title ? 'p-5' : 'px-4 py-5'], className)}
    >
      <div className="flex flex-col gap-2">
        {title && <h2 className={cn('bw-h2 [overflow-wrap:anywhere]', sheet ? 'text-sheet-foreground' : 'text-foreground')}>{title}</h2>}
        {children && <p className={cn('bw-body-md [overflow-wrap:anywhere]', quiet)}>{children}</p>}
      </div>
      {!!actions?.length && (
        <div className="flex flex-wrap gap-2">
          {actions.map((a, i) => (
            <PillButton key={i} size="md" variant="outline" fullWidth={false} icon={a.icon} loading={a.loading} spoken={a.spoken} onClick={a.onClick}>
              {a.label}
            </PillButton>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * A search with no match: it appears while the person types, so a screen reader says it, the same way on every list. It
 * stands where the list does for as long as the search is there, empty until nothing matches: a reader says only what
 * changes in a place it already knows. Any other empty place is plain text.
 * "No match" is only said of a list that was read: `read` is false while it loads or when it couldn't be read, and then
 * `unread` stands there instead (LoadFailed, SkeletonRows), if the page doesn't say it already.
 * One wording: what was searched, and Clear, which empties the search. With a filter chosen the way out of that is there
 * too, by its own name, so "no match" under a filter is never a dead end. With the filter alone nobody searched: it says
 * that there is nothing in it.
 *   <NoMatch read={!!songs} when={shown.length === 0} query={query} onClear={() => setQuery('')} />
 *   <NoMatch … filter={kind === 'all' ? null : { name: t('Riders'), onClear: () => setKind('all') }} />
 */
export const NoMatch: React.FC<{
  read: boolean;
  when: boolean;
  unread?: React.ReactNode;
  /** What was typed. */
  query: string;
  onClear: () => void;
  /** The filter chosen beside the search (null: everything shows), by the words on its button. */
  filter?: { name: string; onClear: () => void } | null;
  /** On a dark sheet. */
  sheet?: boolean;
}> = ({ read, when, unread, query, onClear, filter, sheet }) => {
  const t = useT();
  const place = React.useRef<HTMLDivElement>(null);
  const typed = query.trim();
  const title = typed ? t('No match for “{query}”', { query: typed }) : filter ? t('Nothing in “{name}”', { name: filter.name }) : null;
  // The button goes with the card: a keyboard or a screen reader stays here, above the list that comes back.
  const then = (clear: () => void) => () => {
    place.current?.focus({ preventScroll: true });
    clear();
  };
  return (
    <>
      <div ref={place} role="status" tabIndex={-1} data-no-match="" className="empty:sr-only outline-none">
        {when && read && title ? (
          <EmptyState
            sheet={sheet}
            title={title}
            actions={[...(typed ? [{ label: t('Clear'), onClick: then(onClear) }] : []), ...(filter ? [{ label: t('Clear filter'), onClick: then(filter.onClear) }] : [])]}
          />
        ) : null}
      </div>
      {when && !read ? unread : null}
    </>
  );
};

/**
 * A list while it loads: rows in the shape of the real ones, the same height, so nothing jumps when they arrive.
 * Every page and sheet waits this way: never an empty page with a spinner, never the word "Loading…" alone.
 *   <SkeletonRows />                              rows in one card (Band, gear, to-dos)
 *   <SkeletonRows look="cards" lead="circle" />   one card each (Members)
 *   <SkeletonRows look="plain" count={3} />       no card: song rows, a sheet's lines
 */
export const SkeletonRows: React.FC<{
  count?: number;
  /** What is loading, for screen readers ("Loading songs"). */
  label?: string;
  className?: string;
  look?: 'card' | 'cards' | 'plain';
  /** What the real row starts with: a person or an icon, a date, a box to tick. */
  lead?: 'circle' | 'date' | 'box';
  /** The real row ends with a button. */
  withAction?: boolean;
}> = ({ count = 4, label, className, look = 'card', lead, withAction = false }) => {
  const t = useT();
  const bar = 'rounded-full bg-foreground/10 animate-pulse motion-reduce:animate-none';
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label ?? t('Loading')}
      data-bw-loading=""
      className={cn('w-full flex flex-col', look === 'card' && 'rounded-[24px] bg-card overflow-hidden', look === 'cards' && 'gap-2', className)}
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          aria-hidden
          className={cn('flex items-center gap-3 min-h-[72px] py-3', look !== 'plain' && 'px-4', look === 'cards' ? 'rounded-[24px] bg-card' : i > 0 && 'border-t border-border')}
        >
          {lead && <span className={cn(bar, 'shrink-0', lead === 'circle' ? 'w-11 h-11' : lead === 'date' ? 'w-10 h-10 rounded-[12px]' : 'w-6 h-6 rounded-[6px]')} />}
          <span className="flex-1 min-w-0 flex flex-col gap-2">
            <span className={cn(bar, 'h-4')} style={{ width: `${70 - ((i * 17) % 30)}%` }} />
            <span className={cn(bar, 'h-3')} style={{ width: `${45 - ((i * 11) % 20)}%` }} />
          </span>
          {withAction && <span className={cn(bar, 'w-20 h-11 shrink-0')} />}
        </div>
      ))}
    </div>
  );
};
