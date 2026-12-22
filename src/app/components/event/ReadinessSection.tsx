import React, { useEffect, useId, useState } from 'react';
import { ChevronDown, Minus } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { Tag } from '@/app/components/bw/Screen';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { canSkip, readinessName, type Readiness, type ReadinessItem, type ReadinessKey } from '@/lib/readiness';
import { spot, useSpotAsk } from '@/lib/spotlight';
import { SectionTitle } from './parts';

type T = ReturnType<typeof useT>;

/** One line per readiness item, worded for what is done or still open. */
export function readinessItemLabel(item: ReadinessItem, t: T): string {
  const c = item.count;
  switch (item.key) {
    case 'time':
      return item.done ? t('Start time set') : t('No start time yet');
    case 'venue':
      return item.done ? t('Venue set') : t('No venue yet');
    case 'lineup':
      return c && c.total > 0
        ? t('Lineup · {done} of {total} confirmed', { done: c.done, total: c.total })
        : t('No musicians on the lineup yet');
    case 'setlist':
      return c && c.total > 0 ? t('Setlist · {count} songs', { count: c.total }) : t('No setlist yet');
    case 'tasks':
      return t('To-dos · {done} of {total} done', { done: c?.done ?? 0, total: c?.total ?? 0 });
    case 'deposit':
      return item.done ? t('Deposit paid') : t('Deposit not paid yet');
    case 'lyrics':
      return item.done
        ? t('Lyrics & charts · every song covered')
        : t('Lyrics & charts · {done} of {total} songs', { done: c?.done ?? 0, total: c?.total ?? 0 });
    case 'rider':
      return item.state === 'changed'
        ? t('Rider v{version} · changed after the venue agreed', { version: item.version ?? 1 })
        : item.state === 'agreed'
        ? t('Rider v{version} · the venue says it looks good', { version: item.version ?? 1 })
        : item.state === 'changes'
          ? t('Rider v{version} · the venue asks for changes', { version: item.version ?? 1 })
        : item.state === 'sent'
        ? t('Rider v{version} · sent to the venue', { version: item.version ?? 1 })
        : item.state === 'draft'
          ? t('Rider v{version} · not sent yet', { version: item.version ?? 1 })
          : t('No rider yet');
    case 'contract':
      return item.state === 'signed' ? t('Contract signed') : item.state === 'unsigned' ? t('Contract not signed yet') : t('No contract yet');
  }
}

/** The small outlined action of a row. */
export const READINESS_ROW_ACTION =
  'relative shrink-0 h-8 px-3 rounded-full border border-foreground/25 bw-label-sm text-foreground cursor-pointer whitespace-nowrap after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[""]';

/** The words under a check that is not needed, and its screen-reader sentence. */
const skipSentence = (key: ReadinessKey, t: T) => `${readinessName(key, t)}: ${t('Not needed for this gig')}. ${t('We won’t ask for it or count it.')}`;

/**
 * "Show readiness" on the gig screen (Figma "iPad · 03"): every check with its
 * state. A row with an action (venue, time, lineup, setlist, rider, contract)
 * opens the place that fixes it.
 *
 * Three states, told apart by box and words: done (ticked), to do (empty box,
 * "To do"), not needed (a dash, "Not needed for this gig"). A row an admin
 * skips stays where it was, with Undo, until the page is left; opened again it
 * is under the closed line. Everyone reads the same words, admins act on them.
 */
export const ReadinessSection: React.FC<{
  readiness: Readiness;
  onOpen?: Partial<Record<ReadinessKey, () => void>>;
  /** Admins: a check this gig goes without (false), or asks for again (true). False when it wasn't saved. */
  onNeeded?: (key: ReadinessKey, needed: boolean) => Promise<boolean>;
}> = ({ readiness, onOpen, onNeeded }) => {
  const t = useT();
  const [showSkipped, setShowSkipped] = useState(false);
  // Skipped since the page was opened: still in their place.
  const [justSkipped, setJustSkipped] = useState<ReadinessKey[]>([]);
  const [said, setSaid] = useState('');
  const lineId = useId();
  const isSkipped = (item: ReadinessItem) => readiness.skipped.includes(item);
  const rows = readiness.all.filter((item) => !isSkipped(item) || justSkipped.includes(item.key));
  const folded = readiness.skipped.filter((item) => !justSkipped.includes(item.key));

  // A notice about one of them (spotlight.ts): the closed line opens, and the row is lit there.
  const asked = useSpotAsk('readiness')?.id;
  const revealed = !!asked && folded.some((item) => item.key === asked);
  useEffect(() => {
    if (revealed) setShowSkipped(true);
  }, [revealed]);

  const needed = (item: ReadinessItem, need: boolean) => {
    if (!onNeeded) return;
    haptic.tap();
    const here = (on: boolean) => setJustSkipped((v) => (on ? [...v.filter((k) => k !== item.key), item.key] : v.filter((k) => k !== item.key)));
    here(!need);
    setSaid(need ? `${readinessItemLabel(item, t)}: ${t('To do')}` : skipSentence(item.key, t));
    void onNeeded(item.key, need).then((ok) => {
      if (ok) return;
      if (!need) here(false);
      setSaid('');
    });
  };

  return (
    <section {...spot('readiness')} className="flex flex-col gap-6" aria-label={t('Show readiness')}>
      <SectionTitle
        title={t('SHOW READINESS · {done}/{total}', { done: readiness.done, total: readiness.total })}
        meta={readiness.skipped.length > 0 ? t('{count} not needed', { count: readiness.skipped.length }) : undefined}
      />
      <ul className="bg-card rounded-[16px] px-4 py-1 flex flex-col">
        {rows.map((item, i) => {
          const skipped = isSkipped(item);
          const canAct = !!onNeeded && canSkip(item);
          const open = skipped ? undefined : onOpen?.[item.key];
          const content = (
            <>
              {/* A row that opens its place is the control; a plain row's box is named by it. */}
              {skipped ? (
                <span aria-hidden className="w-8 h-8 shrink-0 rounded-[8px] border-2 border-dashed border-border flex items-center justify-center text-muted-foreground">
                  <Minus className="w-4 h-4" />
                </span>
              ) : (
                <DotCheckbox
                  checked={item.done}
                  activeColor="var(--fg)"
                  checkColor="var(--bg)"
                  inactiveColor="var(--border)"
                  label={open ? undefined : readinessItemLabel(item, t)}
                />
              )}
              <span className={cn('flex-1 min-w-0 flex flex-col items-start gap-1 bw-body-md [overflow-wrap:anywhere]', (item.done || skipped) && 'text-muted-foreground')}>
                {skipped ? (
                  <>
                    <span>{readinessName(item.key, t)}</span>
                    <span className="bw-body-sm text-foreground">{t('Not needed for this gig')}</span>
                    <span className="bw-body-sm">{t('We won’t ask for it or count it.')}</span>
                  </>
                ) : (
                  <>
                    <span>
                      {readinessItemLabel(item, t)}
                      {item.done && open && <span className="sr-only">. {t('Done')}</span>}
                    </span>
                    {canAct && <Tag variant="accent">{t('To do')}</Tag>}
                  </>
                )}
              </span>
              {!item.done && !skipped && !canAct && <Tag variant="accent">{t('To do')}</Tag>}
            </>
          );
          return (
            <li key={item.key} {...spot('readiness', item.key)} data-readiness={item.key} data-state={skipped ? 'not-needed' : item.done ? 'done' : 'to-do'} className={cn('flex items-center gap-3', i > 0 && 'border-t border-border')}>
              {open ? (
                <button type="button" onClick={open} className="flex-1 min-w-0 flex items-center gap-3 py-3 text-left cursor-pointer">
                  {content}
                </button>
              ) : (
                <div className="flex-1 min-w-0 flex items-center gap-3 py-3">{content}</div>
              )}
              {canAct && (
                // One button for both, so the focus stays on it: Skip, then Undo.
                <button
                  type="button"
                  onClick={() => needed(item, skipped)}
                  className={READINESS_ROW_ACTION}
                  aria-label={skipped ? `${t('Undo')}: ${readinessName(item.key, t)}` : t('Skip: {item}. Not needed for this gig', { item: readinessName(item.key, t) })}
                >
                  {skipped ? t('Undo') : t('Skip')}
                </button>
              )}
            </li>
          );
        })}
        {folded.length > 0 && (
          <li className={cn(rows.length > 0 && 'border-t border-border')}>
            <button
              type="button"
              onClick={() => setShowSkipped((v) => !v)}
              aria-expanded={showSkipped}
              aria-controls={lineId}
              className="w-full min-h-11 flex items-center gap-3 py-2 text-left cursor-pointer text-muted-foreground"
            >
              <span className="flex-1 min-w-0 bw-body-sm">{t('Not needed for this gig · {count}', { count: folded.length })}</span>
              <ChevronDown className={cn('w-4 h-4 shrink-0 transition-transform motion-reduce:transition-none', showSkipped && 'rotate-180')} aria-hidden />
            </button>
            <ul id={lineId} hidden={!showSkipped} className={cn(showSkipped && 'flex flex-col pb-2')}>
              {showSkipped &&
                folded.map((item) => (
                  <li key={item.key} {...spot('readiness', item.key)} data-readiness={item.key} data-state="not-needed" className="flex items-center gap-3 min-h-11">
                    <span className="flex-1 min-w-0 bw-body-md text-muted-foreground [overflow-wrap:anywhere]">{readinessName(item.key, t)}</span>
                    {onNeeded && (
                      <button type="button" onClick={() => needed(item, true)} className={READINESS_ROW_ACTION} aria-label={`${t('Bring back')}: ${readinessName(item.key, t)}`}>
                        {t('Bring back')}
                      </button>
                    )}
                  </li>
                ))}
            </ul>
          </li>
        )}
      </ul>
      <span className="sr-only" role="status">{said}</span>
    </section>
  );
};
