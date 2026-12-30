import React from 'react';
import { ChevronDown, ChevronRight } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { MetaLine } from '@/app/components/ui/MetaLine';
import { HomeLabel, ROW_TITLE } from '@/app/components/home/HomeLabel';
import { dateName, useT } from '@/lib/i18n';
import { parseLocalDate, todayLocal } from '@/lib/dates';
import { groupQuotes, quoteStateText, quoteStepLabel, type QuoteGroup, type QuoteSignals, type QuoteTurn } from '@/lib/quoteTurn';
import type { Quote } from '@/app/data/quotes';

/**
 * 2.0: the quotes by whose turn it is. Each row says its state small, the event
 * big, the client and the amount, and has the one button of its next step; the
 * rest of the row opens the quote. Closed quotes wait folded at the end.
 */

const TONE: Record<QuoteGroup, string> = {
  turn: 'bg-accent',
  waiting: 'bg-accent-quote',
  drafts: 'bg-muted-foreground/60',
  booked: 'bg-foreground',
  closed: 'bg-muted-foreground/60',
};

const validDay = (raw?: string | null) => {
  if (!raw) return null;
  const d = parseLocalDate(String(raw).slice(0, 10));
  return isNaN(d.getTime()) ? null : d;
};

const QuoteRow = <Q extends Quote>({ quote, turn, first, signals, money, busy, open, onOpen, onStep }: {
  quote: Q;
  turn: QuoteTurn;
  first: boolean;
  signals?: QuoteSignals | null;
  money: (q: Q) => string;
  busy?: boolean;
  /** On the page beside the list. */
  open?: boolean;
  onOpen: () => void;
  onStep: () => void;
}) => {
  const t = useT();
  const day = validDay(quote.eventDate);
  const thisYear = day?.getFullYear() === parseLocalDate(todayLocal()).getFullYear();
  const sent = quote.sentAt && turn.group === 'waiting' ? new Date(quote.sentAt) : null;
  const title = quote.eventTitle || quote.eventName || t('Untitled quote');
  const action = quoteStepLabel(turn, t);
  const meta = [
    // Said once: a quote with no title of its own has the client's name as its title, and "Sent today" is the state.
    quote.clientName !== title && quote.clientName,
    turn.state !== 'sent_today' && sent && !isNaN(sent.getTime()) ? t('sent {date}', { date: dateName(sent, { month: 'short', day: 'numeric' }) }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className={cn('flex flex-col px-4 py-3', open && 'bw-row-open')} data-quote-state={turn.state}>
      <button
        type="button"
        onClick={onOpen}
        aria-current={open ? 'true' : undefined}
        data-large-stack
        className="w-full min-w-0 min-h-11 flex items-start gap-3 text-left rounded-[16px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
      >
        {/* The gig's day, as in the calendar's rows. */}
        <span data-testid="quote-card-dates" className="w-11 shrink-0 flex flex-col items-center gap-0.5 pt-0.5 text-center">
          {day ? (
            <>
              <span className="bw-label-xs text-muted-foreground">{dateName(day, { month: 'short' })}</span>
              <span className={ROW_TITLE}>{day.getDate()}</span>
              {!thisYear && <span className="bw-label-xs text-muted-foreground">{day.getFullYear()}</span>}
            </>
          ) : (
            <span className="bw-label-xs text-muted-foreground">{t('No date yet')}</span>
          )}
        </span>
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="flex items-baseline gap-2 bw-label-xs text-muted-foreground">
            <span aria-hidden className={cn('w-2 h-2 rounded-full shrink-0', TONE[turn.group])} />
            <span className="min-w-0 [overflow-wrap:break-word]" data-part="kind">{quoteStateText(turn.state, t)}</span>
          </span>
          <span className={cn(ROW_TITLE, 'line-clamp-2 [overflow-wrap:break-word]')} data-part="title">{title}</span>
          {meta && <MetaLine text={meta} className="bw-label-sm text-muted-foreground" />}
        </span>
        <span className="shrink-0 flex items-center gap-1 pt-4 ml-auto">
          <span className="bw-label-md whitespace-nowrap">{money(quote)}</span>
          <ChevronRight className="w-5 h-5 text-muted-foreground" aria-hidden />
        </span>
      </button>
      {turn.state === 'question' && signals?.question && (
        <p className="mt-2 ml-14 bw-body-sm line-clamp-3 [overflow-wrap:anywhere]">“{signals.question}”</p>
      )}
      {action && (
        <button
          type="button"
          onClick={onStep}
          disabled={busy}
          aria-label={`${action}: ${title}`}
          className={cn(
            'self-end mt-2 min-h-11 px-4 rounded-full bw-label-sm transition-transform active:scale-[var(--press-scale,0.97)] disabled:opacity-60',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
            first ? 'bg-accent text-accent-foreground' : 'border-[1.5px] border-foreground/40 text-foreground',
          )}
        >
          {action}
        </button>
      )}
    </li>
  );
};

export const QuoteGroups = <Q extends Quote>({ quotes, signals, money, busy, openClosed, openId, onOpen, onStep }: {
  quotes: Q[];
  signals?: Record<string, QuoteSignals> | null;
  money: (q: Q) => string;
  /** A step is being saved: its button waits. */
  busy?: boolean;
  /** A search or a filter: closed quotes are shown too. */
  openClosed?: boolean;
  /** The quote open beside the list. */
  openId?: string | null;
  onOpen: (q: Q) => void;
  onStep: (q: Q, turn: QuoteTurn) => void;
}) => {
  const t = useT();
  const [closedShown, setClosedShown] = React.useState(false);
  const listId = React.useId();
  const groups = React.useMemo(() => groupQuotes(quotes, signals), [quotes, signals]);
  const name: Record<QuoteGroup, string> = {
    turn: t('Your turn'),
    waiting: t('Waiting for the client'),
    drafts: t('Drafts'),
    booked: t('Booked'),
    closed: t('Closed', { context: 'quotes' }),
  };
  // Nothing but closed quotes: shown, or the page would be a title alone.
  const showClosed = openClosed || closedShown || groups.every((g) => g.group === 'closed');
  return (
    <>
      {groups.map(({ group, rows }, gi) => (
        <section key={group} className="@container flex flex-col gap-3" aria-label={name[group]} data-testid={`quotes-${group}`}>
          {group === 'closed' && !openClosed ? (
            <button
              type="button"
              aria-expanded={showClosed}
              aria-controls={listId}
              onClick={() => setClosedShown((v) => !v)}
              className="min-h-11 flex items-center gap-2 text-left bw-label-md text-foreground"
            >
              <span className="flex-1">{name[group]} · {rows.length}</span>
              <ChevronDown className={cn('w-5 h-5 transition-transform', showClosed && 'rotate-180')} aria-hidden />
            </button>
          ) : (
            <HomeLabel turn={group === 'turn'}>{name[group]} · {rows.length}</HomeLabel>
          )}
          {(group !== 'closed' || showClosed) && (
            <ul id={group === 'closed' ? listId : undefined} className="rounded-[24px] bg-card text-card-foreground overflow-hidden divide-y divide-border">
              {rows.map(({ quote, turn }, i) => (
                <QuoteRow
                  key={quote.id}
                  quote={quote}
                  turn={turn}
                  first={gi === 0 && i === 0 && group !== 'closed'}
                  signals={signals?.[quote.id]}
                  money={money}
                  busy={busy}
                  open={quote.id === openId}
                  onOpen={() => onOpen(quote)}
                  onStep={() => onStep(quote, turn)}
                />
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
};
