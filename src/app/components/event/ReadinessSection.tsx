import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Minus } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { contractStateText, type GigContractState } from '@/lib/contractForm';
import { absentLine } from '@/lib/lineupAbsent';
import { canSkip, leftOutCount, readinessName, type Readiness, type ReadinessItem, type ReadinessKey } from '@/lib/readiness';
import { spot, useSpotAsk } from '@/lib/spotlight';
import { getIsNetworkOnline } from '@/lib/offline/useNetworkStatus';
import { ActionSheet } from '@/app/components/bw/Sheets';
import type { NeededOn, NeededSaved } from './edit/useOverviewEdit';
import { SectionTitle, StatusWord } from './parts';

type T = ReturnType<typeof useT>;

/** One line per readiness item, worded for what is done or still open. */
function cantLine(item: ReadinessItem, t: T): string {
  if (!item.cannot?.length) return '';
  const names = item.cannot.filter(Boolean).join(', ');
  if (names && item.cannot.length > 1) return t('{names} can’t be there', { names, context: 'many' });
  return names ? t('{names} can’t be there', { names }) : t('{count} can’t be there', { count: item.cannot.length, ...(item.cannot.length === 1 && { context: 'one' }) });
}

/** "Nora Lane can’t be there": who said no or left the band, by name. '' when nobody did. */
export const lineupNo = (item: ReadinessItem, t: T): string => absentLine(item.left ?? [], cantLine(item, t), t);

export function readinessItemLabel(item: ReadinessItem, t: T): string {
  const c = item.count;
  switch (item.key) {
    case 'time':
      return item.done ? t('Start time set') : t('No start time yet');
    case 'venue':
      return item.done ? t('Venue set') : t('No venue yet');
    case 'lineup': {
      const count = c && c.total > 0 ? t('Lineup · {done} of {total} confirmed', { done: c.done, total: c.total }) : null;
      const subs = (item.covers ?? []).map((c) => t('{sub} plays for {name}', c));
      if (!item.cannot && !item.left && !subs.length) return count ?? t('No musicians on the lineup yet');
      return [count ?? t('Lineup'), ...subs, lineupNo(item, t)].filter(Boolean).join(' · ');
    }
    case 'setlist':
      return c?.total === 1 ? t('Setlist · {count} song', { count: 1 }) : c && c.total > 0 ? t('Setlist · {count} songs', { count: c.total }) : t('No setlist yet');
    case 'tasks':
      return t('To-dos · {done} of {total} done', { done: c?.done ?? 0, total: c?.total ?? 0 });
    case 'deposit':
      return item.done ? t('Deposit paid') : t('Deposit not paid yet');
    case 'lyrics':
      return item.done
        ? t('Lyrics & charts · every song covered')
        : c?.total === 1
        ? t('Lyrics & charts · {done} of {total} song', { done: c.done, total: 1 })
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
      return contractStateText(!item.state || item.state === 'none' ? null : (item.state as GigContractState), t);
  }
}

/** The small outlined action of a row. */
export const READINESS_ROW_ACTION =
  'relative shrink-0 h-8 px-3 rounded-full border border-foreground/25 bw-label-sm text-foreground cursor-pointer whitespace-nowrap after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[""]';

/** The words under a check that is not needed, and its screen-reader sentence. */
const skipSentence = (key: ReadinessKey, t: T, nights: boolean) => `${readinessName(key, t)}: ${nights ? t('Not needed on all upcoming nights') : t('Not needed for this gig')}. ${t('We won’t ask for it or count it.')}`;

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
  onNeeded?: (key: ReadinessKey, needed: boolean, on?: NeededOn) => Promise<NeededSaved>;
  /** Admins: a place is empty, and this looks for who plays it. */
  onFindSub?: () => void;
  /** A night of a residency: Skip and Bring back ask "This night" or "All upcoming nights". */
  residencyNight?: boolean;
  /** On the day of the gig: one row, "3 things still open", that opens to the same list. */
  folded?: boolean;
  /** "lyrics & charts", "rider": what is open, in the folded row. */
  itemName?: (key: ReadinessKey) => string;
  /** Nothing here while the page's button says what is open; a press on it (`openAsked`) opens the list. */
  quiet?: boolean;
  openAsked?: number;
  /** That list is on the page now. */
  onAskedShown?: (el: HTMLElement | null) => void;
  /** What a gig of this kind starts without: left out by the app, it is added, not brought back. */
  startsWithout?: readonly ReadinessKey[];
}> = ({ readiness, onOpen, onNeeded, onFindSub, residencyNight, folded: oneRow, itemName, quiet, openAsked = 0, onAskedShown, startsWithout }) => {
  const t = useT();
  const [unfolded, setUnfolded] = useState(false);
  const [showSkipped, setShowSkipped] = useState(false);
  // Skipped since the page was opened: still in their place.
  const [justSkipped, setJustSkipped] = useState<ReadinessKey[]>([]);
  // Of those, the ones skipped on every upcoming night: 'some' when a night wasn't saved.
  const [onNights, setOnNights] = useState<Partial<Record<ReadinessKey, 'all' | 'some'>>>({});
  const [asking, setAsking] = useState<{ item: ReadinessItem; need: boolean } | null>(null);
  const [said, setSaid] = useState('');
  const lineId = useId();
  const listId = useId();
  const isSkipped = (item: ReadinessItem) => readiness.skipped.includes(item);
  const rows = readiness.all.filter((item) => !isSkipped(item) || justSkipped.includes(item.key));
  const folded = readiness.skipped.filter((item) => !justSkipped.includes(item.key));

  // A notice about one of them (spotlight.ts): the closed line opens, and the row is lit there.
  const asked = useSpotAsk('readiness')?.id;
  const revealed = !!asked && folded.some((item) => item.key === asked);
  useEffect(() => {
    if (revealed) setShowSkipped(true);
  }, [revealed]);
  // Any readiness notice opens the row: what it is about is lit in the list.
  const anyAsked = !!useSpotAsk('readiness');
  useEffect(() => {
    if (anyAsked) setUnfolded(true);
  }, [anyAsked]);
  useEffect(() => {
    if (openAsked > 0) setUnfolded(true);
  }, [openAsked]);
  const rootRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!unfolded || !openAsked) return;
    onAskedShown?.(rootRef.current);
  }, [unfolded, openAsked, onAskedShown]);
  const listShown = !oneRow || unfolded;

  const backWord = (key: ReadinessKey) => (startsWithout?.includes(key) ? t('Add') : t('Bring back'));
  const tapNeeded = (item: ReadinessItem, need: boolean) => {
    // Undo takes back what the tap before did, on the same nights.
    if (need && justSkipped.includes(item.key)) needed(item, true, onNights[item.key] ? 'undo' : 'this');
    else if (residencyNight) setAsking({ item, need });
    else needed(item, need, 'this');
  };
  // "Bring back" goes away with its row: the focus goes on to that check's own button.
  const listRef = useRef<HTMLUListElement>(null);
  const [focusOn, setFocusOn] = useState<ReadinessKey | null>(null);
  useEffect(() => {
    if (!focusOn) return;
    listRef.current?.querySelector<HTMLElement>(`:scope > [data-readiness="${focusOn}"] button:last-of-type`)?.focus({ preventScroll: true });
    setFocusOn(null);
  }, [focusOn]);
  const needed = (item: ReadinessItem, need: boolean, on: NeededOn) => {
    if (!onNeeded) return;
    haptic.tap();
    const wasHere = justSkipped.includes(item.key);
    const here = (on: boolean) => setJustSkipped((v) => (on ? [...v.filter((k) => k !== item.key), item.key] : v.filter((k) => k !== item.key)));
    here(!need);
    if (need && !wasHere) setFocusOn(item.key);
    const nights = (v: 'all' | 'some' | undefined) => setOnNights((n) => ({ ...n, [item.key]: v }));
    if (!need) nights(on === 'upcoming' ? 'all' : undefined);
    setSaid(need ? `${readinessItemLabel(item, t)}: ${t('To do')}` : skipSentence(item.key, t, on === 'upcoming'));
    void onNeeded(item.key, need, on).then((ok) => {
      if (ok === 'some' && !need) nights('some');
      if (ok) return;
      here(need && wasHere);
      setSaid('');
    });
  };

  const stillOpen = rows.filter((item) => !item.done && !isSkipped(item));

  if (quiet && oneRow && !unfolded) return null;
  return (
    <section ref={rootRef} {...spot('readiness')} data-spot-around className={cn('flex flex-col', oneRow ? 'gap-2' : 'gap-6')} aria-label={t('Show readiness')}>
      {oneRow ? (
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            setUnfolded((v) => !v);
          }}
          aria-expanded={unfolded}
          aria-controls={listId}
          data-testid="readiness-folded"
          className="w-full min-h-16 bg-card rounded-[16px] px-4 py-3 flex items-center gap-3 text-left cursor-pointer"
        >
          {stillOpen.length === 0 && <Check className="w-5 h-5 shrink-0 text-success" aria-hidden />}
          <span className="flex-1 min-w-0 flex flex-col gap-1">
            <span className="bw-h3">
              {stillOpen.length === 0 ? t('Everything is ready') : stillOpen.length === 1 ? t('1 thing still open') : t('{count} things still open', { count: stillOpen.length })}
            </span>
            {stillOpen.length > 0 && (
              <span className="bw-body-sm text-muted-foreground first-letter:uppercase [overflow-wrap:anywhere]">
                {stillOpen.map((i) => (itemName ? itemName(i.key) : readinessName(i.key, t))).join(', ')}
              </span>
            )}
          </span>
          <ChevronDown className={cn('w-4 h-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', unfolded && 'rotate-180')} aria-hidden />
        </button>
      ) : (
        <SectionTitle
          title={t('SHOW READINESS · {done}/{total}', { done: readiness.done, total: readiness.total })}
          meta={readiness.skipped.length > 0 ? leftOutCount(readiness.skipped.length, t) : undefined}
        />
      )}
      <ul ref={listRef} id={listId} hidden={!listShown} className={cn('bg-card rounded-[16px] px-4 py-1', listShown && 'flex flex-col', oneRow && '-mt-1')}>
        {rows.map((item, i) => {
          const skipped = isSkipped(item);
          const canAct = !!onNeeded && canSkip(item);
          const findSub = item.key === 'lineup' && (item.cannot?.length || item.left?.length) ? onFindSub : undefined;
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
                    <span className="bw-body-sm text-foreground">{onNights[item.key] === 'all' ? t('Not needed on all upcoming nights') : t('Not needed for this gig')}</span>
                    <span className="bw-body-sm">{t('We won’t ask for it or count it.')}</span>
                  </>
                ) : (
                  <>
                    <span>
                      {readinessItemLabel(item, t)}
                      {item.done && open && <span className="sr-only">. {t('Done')}</span>}
                    </span>
                    {(canAct || findSub) && <StatusWord tone="wait" className="text-foreground">{t('To do')}</StatusWord>}
                  </>
                )}
              </span>
              {!item.done && !skipped && !canAct && !findSub && <StatusWord tone="wait" className="text-foreground">{t('To do')}</StatusWord>}
            </>
          );
          return (
            <li key={item.key} {...spot('readiness', item.key)} data-spot-around data-readiness={item.key} data-state={skipped ? 'not-needed' : item.done ? 'done' : 'to-do'} className={cn('flex items-center gap-3', i > 0 && 'border-t border-border')}>
              {open ? (
                <button type="button" onClick={open} className="flex-1 min-w-0 flex items-center gap-3 py-3 text-left cursor-pointer">
                  {content}
                </button>
              ) : (
                <div className="flex-1 min-w-0 flex items-center gap-3 py-3">{content}</div>
              )}
              {findSub && (
                <button type="button" onClick={findSub} className={READINESS_ROW_ACTION}>
                  {t('Find a sub', { context: 'button' })}
                </button>
              )}
              {canAct && (
                // One button for both, so the focus stays on it: Skip, then Undo.
                <button
                  type="button"
                  onClick={() => tapNeeded(item, skipped)}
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
              <span className="flex-1 min-w-0 bw-body-sm">{folded.length === 1 ? `${t('Not needed for this gig')} · 1` : t('Not needed for this gig · {count}', { count: folded.length })}</span>
              <ChevronDown className={cn('w-4 h-4 shrink-0 transition-transform motion-reduce:transition-none', showSkipped && 'rotate-180')} aria-hidden />
            </button>
            <ul id={lineId} hidden={!showSkipped} className={cn(showSkipped && 'flex flex-col pb-2')}>
              {showSkipped &&
                folded.map((item) => (
                  <li key={item.key} {...spot('readiness', item.key)} data-spot-around data-readiness={item.key} data-state="not-needed" className="flex items-center gap-3 min-h-11">
                    <span className="flex-1 min-w-0 bw-body-md text-muted-foreground [overflow-wrap:anywhere]">{readinessName(item.key, t)}</span>
                    {onNeeded && (
                      <button type="button" onClick={() => tapNeeded(item, true)} className={READINESS_ROW_ACTION} aria-label={`${backWord(item.key)}: ${readinessName(item.key, t)}`}>
                        {backWord(item.key)}
                      </button>
                    )}
                  </li>
                ))}
            </ul>
          </li>
        )}
      </ul>
      <span className="sr-only" role="status">{said}</span>
      {residencyNight && onNeeded && (
        <ActionSheet
          open={!!asking}
          onClose={() => setAsking(null)}
          tone="light"
          title={asking ? `${asking.need ? backWord(asking.item.key) : t('Skip')}: ${readinessName(asking.item.key, t)}` : ''}
          actions={
            asking
              ? [
                  { key: 'this-night', label: t('This night'), onSelect: () => needed(asking.item, asking.need, 'this') },
                  {
                    key: 'upcoming-nights',
                    label: t('All upcoming nights'),
                    hint: getIsNetworkOnline() ? t('This one and every night still to come.') : t('Needs an internet connection.'),
                    disabled: !getIsNetworkOnline(),
                    onSelect: () => needed(asking.item, asking.need, 'upcoming'),
                  },
                ]
              : []
          }
        />
      )}
    </section>
  );
};
