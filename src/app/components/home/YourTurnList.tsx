import React from 'react';
import { askSpot, type SpotFocus } from '@/lib/spotlight';
import { Calendar, ChevronRight, FileText, ListChecks, Lock, Music, Poll, Repeat, Users, Wallet } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { EmptyState } from '@/app/components/ui/EmptyState';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { useT, dateName, intlLocale } from '@/lib/i18n';
import { currencySymbol, money } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';

import { parseLocalDate, todayLocal } from '@/lib/dates';
import { holdDay } from '@/lib/dateHolds';
import type { TurnEvent, TurnItem } from '@/lib/yourTurn';
import type { ContextTone } from '@/app/components/bw/Screen';
import { HomeLabel, ROW_TITLE } from './HomeLabel';
import { useCardOpen } from '@/app/hooks/useCardOpen';
import { AnswerPair, type AskKind } from '@/app/components/answers/AnswerPair';
import { undoAnswer, useGivenAnswers, type RowAnswer } from '@/lib/rowAnswer';
import { clockRange } from '@/lib/clock';

/** An amount in the gig's own currency (final total audit #4); none known: the band's. */
const gigMoney = (n: number, currency?: string): string => (currency ? moneyWithCents(n, currencySymbol(currency), intlLocale()) : money(n, 'auto'));

/**
 * Part U (U2.1): Home's "Your turn · n". One row per thing waiting on the
 * person: icon, what it is, a dot + mono line, and ONE action (44 px).
 * The first row's action is the filled one; the phone shows `limit` rows and
 * "n more".
 *
 * 2.0: a question is answered on its row. "Can you play?" shows both answers
 * (AnswerPair, with Undo), a rehearsal poll its dates (PollPads); a tap on the
 * row's words still opens all the facts.
 */

export interface YourTurnHandlers {
  onOpenEvent: (eventId: string, date?: string) => void;
  onOpenHold: (eventId: string) => void;
  /** With the gig's date: My money opens on its year (final total audit #13). */
  onPay: (eventId: string, date?: string) => void;
  onVote: (pollId: string) => void;
  onBuildPoll: (pollId: string) => void;
  onFollowUp: (quoteId: string) => void;
  onPractise: (songId: string, title?: string | null) => void;
  /** 246: an accepted quote, to make its gig (admins). */
  onOpenQuote?: (quoteId: string) => void;
  /** 246: "Got it" on a confirmed date (members). */
  onAckDate?: (quoteId: string) => void;
  /** A series ending in two weeks: 3 more months (admins, owner request Dec 15). */
  onExtendSeries?: (eventId: string) => void;
  /** 250: open a residency's page (to extend it). */
  onOpenResidency?: (seriesId: string) => void;
  /** 2.0: an answer given on the row (held for its Undo by lib/rowAnswer). Absent: the row opens the event to answer. */
  onAnswer?: (item: Extract<TurnItem, { kind: 'rsvp' | 'hold' }>, answer: RowAnswer) => void;
  /** The answer sheet, with a note to write: gigs and rehearsals. */
  onAnswerNote?: (item: Extract<TurnItem, { kind: 'rsvp' }>, answer: RowAnswer) => void;
  /** The poll's dates to tap, on its row; null: not here, the row opens the poll. */
  renderPoll?: (pollId: string) => React.ReactNode;
}

const TONE_DOT: Record<ContextTone, string> = {
  turn: 'bg-accent',
  gig: 'bg-accent-gig',
  rehearsal: 'bg-accent-rehearsal',
  quote: 'bg-accent-quote',
  personal: 'bg-accent-personal',
  danger: 'bg-destructive-solid',
  muted: 'bg-muted-foreground/60',
};

/**
 * A row about an event carries that event's colour, as in the calendar
 * (owner, 30 Nov). The lime "your turn" dot is the section label's.
 */
const eventTone = (type: TurnEvent['type']): ContextTone =>
  type === 'rehearsal' ? 'rehearsal' : type === 'personal' ? 'personal' : 'gig';

/** "Nov 17", never broken between the two. */
const shortDate = (raw?: string | null) => {
  if (!raw) return '';
  const d = parseLocalDate(raw);
  return isNaN(d.getTime()) ? '' : `${dateName(d, { month: 'short' })}\u00a0${d.getDate()}`;
};
const weekday = (raw?: string | null) => {
  if (!raw) return '';
  const d = new Date(raw);
  return isNaN(d.getTime()) ? '' : dateName(d, { weekday: 'short' });
};

/** Opens the gig's page on the exact spot, lit (as its notification does). */
const openAt = (eventId: string, focus: SpotFocus, open: () => void) => {
  open();
  askSpot(focus, { scope: eventId });
};

interface RowView {
  icon: React.ReactNode;
  title: string;
  meta: string;
  /** The line wraps to two lines instead of being cut (a confirmed date: band, day, time and place are all read); 'whole': to as many as it takes. */
  wrapMeta?: boolean | 'whole';
  tone: ContextTone;
  action: string;
  /** What the button is about, for screen readers, when the title alone doesn't say. */
  subject?: string;
  onAction: () => void;
  /** Answered on the row: the question's words, the event and what to do with an answer. */
  ask?: { kind: AskKind; eventId: string; onAnswer: (a: RowAnswer) => void; onNote?: (a: RowAnswer) => void };
  /** Answered on the row in its own way (a poll's dates). */
  body?: React.ReactNode;
}

function useRow(item: TurnItem, isAdmin: boolean, h: YourTurnHandlers): RowView {
  const t = useT();
  switch (item.kind) {
    case 'accepted':
      return {
        icon: <FileText />,
        title: t('Quote accepted – create the gig'),
        meta: [item.client || item.title, shortDate(item.date)].filter(Boolean).join(' · '),
        tone: 'quote',
        action: t('Create gig'),
        onAction: () => h.onOpenQuote?.(item.quoteId),
      };
    case 'confirmed':
      return {
        icon: <Calendar />,
        title: t('Date confirmed'),
        // The band first: the card can come from a band other than the one on screen (Codex audit 12-17 #11).
        meta: [item.bandName, holdDay(item.date), item.time, item.place].filter(Boolean).join(' · '),
        wrapMeta: true,
        tone: 'gig',
        action: t('Got it'),
        onAction: () => h.onAckDate?.(item.quoteId),
      };
    case 'rsvp':
      return {
        icon: <Users />,
        title: item.possible ? t('Possible gig') : item.event.seriesId ? t('Are you in for the residency?') : t('Are you in?'),
        // Answered as it is: the day, the time and the place are on the row.
        meta: [item.event.title, item.event.date ? holdDay(item.event.date) : '', clockRange(item.event.start, item.event.end), item.event.place].filter(Boolean).join(' · '),
        wrapMeta: 'whole',
        tone: eventTone(item.event.type),
        action: t('Answer'),
        subject: item.event.title,
        onAction: () => openAt(item.event.id, { kind: 'answer' }, () => h.onOpenEvent(item.event.id, item.event.date ?? undefined)),
        // A residency is one answer for many nights: its page shows them first.
        ...(h.onAnswer && !item.event.seriesId && item.event.date
          ? {
              ask: {
                kind: item.possible ? ('possible' as const) : ('booked' as const),
                eventId: item.event.id,
                onAnswer: (a: RowAnswer) => h.onAnswer!(item, a),
                ...(h.onAnswerNote ? { onNote: (a: RowAnswer) => h.onAnswerNote!(item, a) } : {}),
              },
            }
          : {}),
      };
    case 'hold':
      return {
        icon: <Calendar />,
        // The band asking, on the row (case 90): a musician in several bands knows before Answer.
        title: item.bandName ? `${t('Possible gig')} · ${item.bandName}` : t('Possible gig'),
        meta: [holdDay(item.date), item.time, item.place].filter(Boolean).join(' · '),
        wrapMeta: 'whole',
        tone: 'gig',
        action: t('Answer'),
        subject: [t('Possible gig'), holdDay(item.date)].join(', '),
        onAction: () => h.onOpenHold(item.eventId),
        ...(h.onAnswer ? { ask: { kind: 'possible' as const, eventId: item.eventId, onAnswer: (a: RowAnswer) => h.onAnswer!(item, a) } } : {}),
      };
    case 'payout':
      // M1: the shares wait for the client's money (said to admins only).
      if (isAdmin && item.locked) {
        return {
          icon: <Lock />,
          title: t('Payouts locked'),
          meta: [t('Until the client has paid in full'), [item.title, shortDate(item.date)].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
          tone: 'muted',
          action: t('Open', { context: 'verb' }),
          onAction: () => h.onPay(item.eventId, item.date ?? undefined),
        };
      }
      return isAdmin
        ? {
            icon: <Wallet />,
            title: t('Payouts due'),
            meta: [
              t('{amount} to {count}', { amount: gigMoney(item.total, item.currency), count: item.people }),
              [item.title, shortDate(item.date)].filter(Boolean).join(', '),
            ]
              .filter(Boolean)
              .join(' · '),
            tone: 'muted',
            action: t('Pay'),
            onAction: () => h.onPay(item.eventId, item.date ?? undefined),
          }
        : {
            icon: <Wallet />,
            title: t("You're owed {amount}", { amount: gigMoney(item.total, item.currency) }),
            meta: [item.title, shortDate(item.date)].filter(Boolean).join(', '),
            tone: 'muted',
            action: t('Open', { context: 'verb' }),
            onAction: () => h.onPay(item.eventId, item.date ?? undefined),
          };
    case 'received':
      return {
        icon: <Wallet />,
        title: t('{amount} sent to you', { amount: gigMoney(item.amount, item.currency) }),
        meta: [item.reminder ? t('Still waiting for your “Received”') : '', [item.title, shortDate(item.date)].filter(Boolean).join(', ')]
          .filter(Boolean)
          .join(' · '),
        tone: 'muted',
        action: t('Confirm'),
        onAction: () => h.onPay(item.eventId, item.date ?? undefined),
      };
    case 'unconfirmed':
      return {
        icon: <Wallet />,
        title: item.userIds.length === 1 ? t('1 payout not confirmed') : t('{count} payouts not confirmed', { count: item.userIds.length }),
        meta: [gigMoney(item.total, item.currency), [item.title, shortDate(item.date)].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
        tone: 'muted',
        action: t('Open', { context: 'verb' }),
        onAction: () => h.onPay(item.eventId, item.date ?? undefined),
      };
    case 'vote':
      return {
        icon: <Poll />,
        title: t('Pick a rehearsal date'),
        // The poll's own title first: with two polls open (or on the Duo's Band desk) it says which.
        meta: [
          item.title,
          item.invited ? t('{done} of {total} voted', { done: item.voted, total: item.invited }) : '',
          item.closesAt ? t('Closes {day}', { day: weekday(item.closesAt) }) : '',
        ]
          .filter(Boolean)
          .join(' · '),
        wrapMeta: 'whole',
        tone: 'rehearsal',
        action: t('Vote'),
        subject: item.title || undefined,
        onAction: () => h.onVote(item.pollId),
        body: h.renderPoll?.(item.pollId) ?? undefined,
      };
    case 'lock':
      return {
        icon: <Poll />,
        title: t('Lock in a rehearsal date'),
        meta: [item.title, item.invited ? t('{done} of {total} voted', { done: item.voted, total: item.invited }) : ''].filter(Boolean).join(' · '),
        tone: 'rehearsal',
        action: t('Lock in'),
        onAction: () => h.onVote(item.pollId),
      };
    case 'proposal':
      return {
        icon: <Poll />,
        title: t('Rehearsal proposal'),
        meta: item.title,
        tone: 'rehearsal',
        action: t('Build poll'),
        onAction: () => h.onBuildPoll(item.pollId),
      };
    case 'todo': {
      const title = item.count === 1 ? t('To-do: {title}', { title: item.first.title }) : t('{count} to-dos', { count: item.count });
      // Of several, only what is late is told; the page has each one's day.
      const by = item.count === 1 ? item.first.due : item.late;
      const due = !by ? '' : t(by < todayLocal() ? 'Was due {date}' : 'Due {date}', { date: shortDate(by) });
      return {
        icon: <ListChecks />,
        title,
        meta: [item.event.title, due || shortDate(item.event.date)].filter(Boolean).join(' · '),
        // Its end is when it's due: never cut.
        wrapMeta: 'whole',
        tone: eventTone(item.event.type),
        action: t('Open', { context: 'verb' }),
        // "3 to-dos" on two gigs would read the same.
        subject: [title, item.event.title].filter(Boolean).join(', '),
        onAction: () => openAt(item.event.id, { kind: 'todo', id: item.first.id }, () => h.onOpenEvent(item.event.id, item.event.date ?? undefined)),
      };
    }
    case 'seriesEnds':
      // Owner request Dec 15: two weeks before a series ends, admins extend it.
      return {
        icon: <Repeat />,
        title: t('This series ends {date}', { date: shortDate(item.lastDate) }),
        meta: item.title,
        tone: 'rehearsal',
        action: h.onExtendSeries ? t('Extend') : t('Open', { context: 'verb' }),
        onAction: () => (h.onExtendSeries ? h.onExtendSeries(item.eventId) : h.onOpenEvent(item.eventId)),
      };
    case 'lineup':
      return {
        icon: <Users />,
        title:
          item.pending.length === 1
            ? t("{name} hasn't answered", { name: item.pending[0].split(' ')[0] })
            : t("{count} haven't answered", { count: item.pending.length }),
        meta: [item.event.title, shortDate(item.event.date)].filter(Boolean).join(' · '),
        tone: eventTone(item.event.type),
        action: t('Open', { context: 'verb' }),
        onAction: () => openAt(item.event.id, { kind: 'lineup' }, () => h.onOpenEvent(item.event.id, item.event.date ?? undefined)),
      };
    case 'residency_end':
      return {
        icon: <Calendar />,
        title: item.days <= 0 ? t('This residency ends tonight: extend?') : t('This residency ends in {n} days: extend?', { n: item.days }),
        meta: [item.title, shortDate(item.last)].filter(Boolean).join(' · '),
        tone: 'gig',
        action: t('Extend'),
        onAction: () => h.onOpenResidency?.(item.seriesId),
      };
    case 'quote':
      return {
        icon: <FileText />,
        title: t('Quote: no reply'),
        meta: [t('{count} days', { count: item.days }), item.client || item.title].filter(Boolean).join(' · '),
        tone: 'quote',
        action: t('Follow up'),
        onAction: () => h.onFollowUp(item.quoteId),
      };
    case 'practise':
      return {
        icon: <Music />,
        title: t('To practice: {title}', { title: item.title || t('Song') }),
        meta: [
          item.notes === 1 ? t('1 note') : t('{count} notes', { count: item.notes }),
          t('From the rehearsal of {date}', { date: shortDate(item.lastDate) }),
        ].join(' · '),
        tone: 'rehearsal',
        action: t('Open', { context: 'verb' }),
        onAction: () => h.onPractise(item.songId, item.title),
      };
  }
}

const RowHead: React.FC<{ row: RowView }> = ({ row }) => (
  <>
    <span
      aria-hidden
      className="w-11 h-11 rounded-full bg-background/60 dark:bg-black/25 flex items-center justify-center shrink-0 [&_svg]:w-5 [&_svg]:h-5"
    >
      {row.icon}
    </span>
    <span className="flex-1 min-w-0 flex flex-col gap-1">
      <span className={cn(ROW_TITLE, '[overflow-wrap:break-word]')}>{row.title}</span>
      {row.meta && (
        // A line that is cut short doesn't count for that width.
        <span className={cn('flex gap-2 bw-label-sm text-muted-foreground min-w-0', row.wrapMeta ? 'items-start' : 'items-center contain-inline-size')}>
          <span aria-hidden data-tone={row.tone} className={cn('w-2 h-2 rounded-full shrink-0', row.wrapMeta && 'mt-[0.3em]', TONE_DOT[row.tone])} />
          <span className={row.wrapMeta === 'whole' ? 'min-w-0 break-words' : row.wrapMeta ? 'line-clamp-2 break-words' : 'truncate'}>{row.meta}</span>
        </span>
      )}
    </span>
  </>
);

const TurnRow: React.FC<{ item: TurnItem; first: boolean; isAdmin: boolean; handlers: YourTurnHandlers }> = ({ item, first, isAdmin, handlers }) => {
  const row = useRow(item, isAdmin, handlers);
  const given = useGivenAnswers();
  // A tap anywhere on the row does what its button says (owner, 11 Dec); on a question, it opens the facts.
  const card = useCardOpen(row.onAction);
  if (row.ask || row.body) {
    return (
      <li {...card} className="flex flex-col gap-3 px-4 py-4 @min-[560px]:flex-row @min-[560px]:items-center" data-turn={item.kind}>
        <button
          type="button"
          data-card-primary
          onClick={row.onAction}
          className="flex-1 min-w-0 min-h-11 flex items-center gap-3 text-left rounded-[16px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          <RowHead row={row} />
          <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
        <div className="min-w-0 @min-[560px]:w-[280px] @min-[560px]:shrink-0">
          {row.ask ? (
            <AnswerPair
              ask={row.ask.kind}
              subject={row.subject ?? row.title}
              given={given[row.ask.eventId]}
              onAnswer={row.ask.onAnswer}
              onUndo={() => undoAnswer(row.ask!.eventId)}
              onNote={row.ask.onNote}
            />
          ) : (
            row.body
          )}
        </div>
      </li>
    );
  }
  return (
    <li {...card} className="flex flex-wrap items-center gap-3 px-4 py-3 min-h-[72px]" data-turn={item.kind}>
      {/* As wide as the longest word at least: with large text the button goes under, instead of splitting it. */}
      <span className="grow shrink basis-[min-content] min-w-0 max-w-full flex items-center gap-3">
        <RowHead row={row} />
      </span>
      <button
        type="button"
        data-card-primary
        onClick={row.onAction}
        // The row's subject is in the name: "Pay: Payouts due".
        aria-label={`${row.action}: ${row.subject ?? row.title}`}
        className={cn(
          'ml-auto shrink-0 min-h-11 min-w-11 px-4 rounded-full bw-label-sm whitespace-nowrap',
          'transition-transform active:scale-[var(--press-scale,0.97)]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
          first ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border-[1.5px] border-foreground/40 text-foreground',
        )}
      >
        {row.action}
      </button>
    </li>
  );
};

export const YourTurnList: React.FC<{
  items: TurnItem[];
  isAdmin: boolean;
  handlers: YourTurnHandlers;
  /** Rows shown before "n more" (phone); omit to show all (iPad). */
  limit?: number;
  className?: string;
  /** Something that could wait on me could not be read: never "all caught up". */
  unread?: boolean;
  onRetry?: () => void;
}> = ({ items, isAdmin, handlers, limit, className, unread, onRetry }) => {
  const t = useT();
  const [all, setAll] = React.useState(false);
  const headingId = React.useId();
  const shown = all || !limit ? items : items.slice(0, limit);
  const hidden = items.length - shown.length;
  const couldNotCheck = unread && <LoadFailed compact message={t('Couldn’t check what’s waiting for you.')} onRetry={onRetry} />;
  if (!items.length && unread) {
    return (
      <section className={cn('flex flex-col gap-3', className)} aria-labelledby={headingId} data-testid="your-turn">
        <HomeLabel id={headingId} turn>
          {t('Your turn')}
        </HomeLabel>
        {couldNotCheck}
      </section>
    );
  }
  if (!items.length) {
    return (
      <section className={cn('flex flex-col gap-1', className)} aria-labelledby={headingId} data-testid="your-turn">
        <h2 id={headingId} className={ROW_TITLE}>
          {t('You’re all caught up')}
        </h2>
        <EmptyState variant="line" title={t('Nothing needs you right now')} className="py-0" />
      </section>
    );
  }
  return (
    <section className={cn('flex flex-col gap-3', className)} aria-labelledby={headingId} data-testid="your-turn">
      <HomeLabel id={headingId} turn>
        {/* The bare words are the Academy's label for this list (Home, Band desk, My money). */}
        {t('Your turn')} · {items.length}
      </HomeLabel>
      <ul className="@container rounded-[24px] bg-card text-card-foreground overflow-hidden divide-y divide-border">
        {shown.map((item, i) => (
          <TurnRow key={item.id} item={item} first={i === 0} isAdmin={isAdmin} handlers={handlers} />
        ))}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="self-start min-h-11 px-1 bw-label-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          {t('{count} more', { count: hidden })}
        </button>
      )}
      {couldNotCheck}
    </section>
  );
};
