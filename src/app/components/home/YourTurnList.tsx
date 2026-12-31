import { TravelLine } from '@/app/components/travel/Travel';
import { formatTime12 } from '@/app/components/event/format';
import { askedAgainChanges, type AskNotice } from '@/lib/askedAgain';
import { useTravel } from '@/lib/travel';
import React from 'react';
import { askSpot, spot, useSpotAsk, type SpotFocus } from '@/lib/spotlight';
import { AlertTriangle, Calendar, ChevronRight, FileText, ListChecks, ListMusic, Lock, MessageCircle, Mic2, Music, Poll, Repeat, Send, Users, Wallet } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { EmptyState } from '@/app/components/ui/EmptyState';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { useT, dateName, intlLocale } from '@/lib/i18n';
import { currencySymbol, money } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';

import { parseLocalDate, todayLocal } from '@/lib/dates';
import { holdDay } from '@/lib/dateHolds';
import { givenFor } from '@/lib/oneNight';
import type { TurnEvent, TurnItem } from '@/lib/yourTurn';
import { quoteStateText, quoteStepLabel, type QuoteTurn } from '@/lib/quoteTurn';
import type { OwingClient } from '@/lib/moneyOverview';
import { askWord } from '@/app/components/money/useAskClient';
import type { ContextTone } from '@/app/components/bw/Screen';
import { HomeLabel, ROW_TITLE } from './HomeLabel';
import { FIND_SUB } from '@/app/components/event/EventSpots';
import { MetaLine } from '@/app/components/ui/MetaLine';
import { useCardOpen } from '@/app/hooks/useCardOpen';
import { AlsoOn } from '@/app/components/event/AlsoThatDay';
import { AnswerPair, type AskKind } from '@/app/components/answers/AnswerPair';
import { undoAnswer, useGivenAnswers, type RowAnswer } from '@/lib/rowAnswer';
import { clockRange } from '@/lib/clock';
import { absentLine, hasLeft } from '@/lib/lineupAbsent';
import { DotText } from '@/app/components/bw/DotText';
import { FitText } from '@/app/components/bw/FitText';
import { BigDate } from '@/app/components/strong/BigDate';
import { RollNumber } from '@/app/components/strong/RollNumber';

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
  /** Another band's request to me as a sub: Sub gigs, on it. */
  onOpenSub?: (requestId: string) => void;
  /** With the gig's date: My money opens on its year (final total audit #13). */
  onPay: (eventId: string, date?: string) => void;
  onVote: (pollId: string) => void;
  onBuildPoll: (pollId: string) => void;
  /** The members' song suggestions, to review (admins). */
  onReviewSuggestions?: () => void;
  /** A client late to pay (admins): the same sheet as in Money. */
  onAskClient?: (client: OwingClient) => void;
  onPractise: (songId: string, title?: string | null) => void;
  /** "How do you plug in?": as its notification does. */
  onPlugIn?: (noticeId: string) => void;
  /** The quote itself (admins): the same place its row in Quotes opens. */
  /** With what its button says: the same step as on the quote's row in Quotes. */
  onOpenQuote?: (quoteId: string, turn: QuoteTurn) => void;
  /** 246: "Close" on a confirmed date (members). */
  onAckDate?: (quoteId: string) => void;
  /** A series ending in two weeks: 3 more months (admins, owner request Dec 15). */
  onExtendSeries?: (eventId: string) => void;
  /** 250: open a residency's page (to extend it). */
  onOpenResidency?: (seriesId: string) => void;
  /** 2.0: an answer given on the row (held for its Undo by lib/rowAnswer). Absent: the row opens the event to answer. */
  onAnswer?: (item: Extract<TurnItem, { kind: 'rsvp' | 'hold' }>, answer: RowAnswer) => void;
  /** A note to write with the answer given. */
  onAnswerNote?: (item: Extract<TurnItem, { kind: 'rsvp' | 'hold' }>, answer: RowAnswer) => void;
  /** The admins weren't told of a saved answer: the notice again. */
  onTellAdmins?: () => void;
  /** The poll's dates to tap, on its row; null: not here, the row opens the poll. */
  renderPoll?: (pollId: string) => React.ReactNode;
  /** The notices, for what an "Are you in?" asked again says changed (258). */
  notices?: readonly AskNotice[];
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
  return isNaN(d.getTime()) ? '' : dateName(d, { month: 'short', day: 'numeric' }).replace(/ /g, '\u00a0');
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
  /** What it is, small ("Possible gig", "Payouts due"): as in the inbox. */
  kind: string;
  /** What it is about, big: the gig's, the poll's or the song's name. */
  title: string;
  /** The facts, on as many lines as they take: never cut. */
  meta: string;
  tone: ContextTone;
  action: string;
  /** What the button is about, for screen readers, when the title alone doesn't say. */
  subject?: string;
  onAction: () => void;
  /** Answered on the row: the question's words, the event and what to do with an answer. */
  ask?: { kind: AskKind; eventId: string; onAnswer: (a: RowAnswer) => void; onNote?: (a: RowAnswer) => void; repeats?: boolean };
  /** Answered on the row in its own way (a poll's dates). */
  body?: React.ReactNode;
}

function useRow(item: TurnItem, isAdmin: boolean, h: YourTurnHandlers): RowView {
  const t = useT();
  switch (item.kind) {
    case 'sub':
      return {
        icon: <Users />,
        kind: [item.changed ? t('Something changed') : t('Are you in?'), item.bandName].join(' · '),
        title: item.event.title || t('Untitled Event'),
        meta: [item.event.date ? holdDay(item.event.date) : '', clockRange(item.event.start, item.event.end), item.event.place].filter(Boolean).join(' · '),
        tone: eventTone(item.event.type),
        action: t('Answer'),
        subject: item.event.title,
        onAction: () => h.onOpenSub?.(item.requestId),
      };
    case 'untold':
      return {
        icon: <AlertTriangle />,
        kind: t('Your answer'),
        title: item.title || t('Untitled Event'),
        meta: [shortDate(item.date), t('The admins weren’t told yet')].filter(Boolean).join(' · '),
        tone: 'danger',
        action: t('Try again'),
        onAction: () => h.onTellAdmins?.(),
      };
    case 'confirmed':
      return {
        icon: <Calendar />,
        kind: t('Date confirmed'),
        title: holdDay(item.date),
        // The band first: the card can come from a band other than the one on screen (Codex audit 12-17 #11).
        meta: [item.bandName, item.time, item.place].filter(Boolean).join(' · '),
        tone: 'gig',
        action: t('Close'),
        onAction: () => h.onAckDate?.(item.quoteId),
      };
    case 'rsvp': {
      // Asked again because it moved: said here too, as on the gig's page.
      const moved = item.possible || item.event.seriesId || item.event.type !== 'gig' ? [] : askedAgainChanges(h.notices, { eventId: item.event.id, date: item.event.date ?? undefined, time: item.event.start ?? undefined, is_recurring: item.event.repeats });
      const was = moved.map((c) => (c.key === 'date' ? dateName(parseLocalDate(c.before), { weekday: 'short', month: 'short', day: 'numeric' }) : formatTime12(c.before))).join(', ');
      return {
        // A date to keep free has the calendar's icon, as in a member's row.
        icon: item.possible ? <Calendar /> : <Users />,
        // Another band's: its name, as on a possible gig.
        kind: [item.possible ? t('Possible gig') : item.event.seriesId ? t('Are you in for the residency?') : moved.length ? t('Something changed') : t('Are you in?'), item.bandName].filter(Boolean).join(' · '),
        title: item.event.title || t('Untitled Event'),
        // Answered as it is: the day, the time and the place are on the row.
        meta: [item.event.date ? holdDay(item.event.date) : '', clockRange(item.event.start, item.event.end), item.event.place, was ? (moved.some((c) => c.key === 'date') ? t('Was {date}', { date: was }) : t('Was {time}', { time: was })) : ''].filter(Boolean).join(' · '),
        // Not confirmed yet: the calendar's color for it, on every row that asks.
        tone: item.possible ? 'quote' : eventTone(item.event.type),
        action: t('Answer'),
        subject: item.event.title,
        onAction: () => openAt(item.event.id, { kind: 'answer' }, () => h.onOpenEvent(item.event.id, item.event.date ?? undefined)),
        // A residency is one answer for many nights: its page shows them first.
        ...(h.onAnswer && !item.event.seriesId && item.event.date
          ? {
              ask: {
                kind: item.possible ? ('possible' as const) : ('booked' as const),
                eventId: item.event.id,
                ...(item.event.repeats ? { repeats: true } : {}),
                onAnswer: (a: RowAnswer) => h.onAnswer!(item, a),
                ...(h.onAnswerNote ? { onNote: (a: RowAnswer) => h.onAnswerNote!(item, a) } : {}),
              },
            }
          : {}),
      };
    }
    case 'hold':
      return {
        icon: <Calendar />,
        // The band asking, on the row (case 90): a musician in several bands knows before Answer.
        // It has no name to tell: the day is what is asked.
        kind: item.bandName ? `${t('Possible gig')} · ${item.bandName}` : t('Possible gig'),
        title: holdDay(item.date),
        meta: [item.time, item.place].filter(Boolean).join(' · '),
        tone: 'quote',
        action: t('Answer'),
        subject: [t('Possible gig'), holdDay(item.date)].join(', '),
        onAction: () => h.onOpenHold(item.eventId),
        ...(h.onAnswer ? { ask: { kind: 'possible' as const, eventId: item.eventId, onAnswer: (a: RowAnswer) => h.onAnswer!(item, a), ...(h.onAnswerNote ? { onNote: (a: RowAnswer) => h.onAnswerNote!(item, a) } : {}) } } : {}),
      };
    case 'payout':
      // M1: the shares wait for the client's money (said to admins only).
      if (isAdmin && item.locked) {
        return {
          icon: <Lock />,
          kind: t('Payouts due'),
          title: item.title || t('Untitled Event'),
          meta: [shortDate(item.date), t('The client hasn’t paid yet')].filter(Boolean).join(' · '),
          tone: 'muted',
          action: t('Open', { context: 'verb' }),
          onAction: () => h.onPay(item.eventId, item.date ?? undefined),
        };
      }
      return isAdmin
        ? {
            icon: <Wallet />,
            kind: t('Payouts due'),
            title: item.title || t('Untitled Event'),
            meta: [
              item.people === 1 ? gigMoney(item.total, item.currency) : t('{amount} to {count} musicians', { amount: gigMoney(item.total, item.currency), count: item.people }),
              shortDate(item.date),
            ]
              .filter(Boolean)
              .join(' · '),
            tone: 'muted',
            // The app records that the money went out, it moves none: the word of the gig's Fee & payouts, which it opens.
            action: t('Mark as sent'),
            onAction: () => h.onPay(item.eventId, item.date ?? undefined),
          }
        : {
            icon: <Wallet />,
            kind: t("You're owed {amount}", { amount: gigMoney(item.total, item.currency) }),
            title: item.title || t('Untitled Event'),
            meta: shortDate(item.date),
            tone: 'muted',
            action: t('Open', { context: 'verb' }),
            onAction: () => h.onPay(item.eventId, item.date ?? undefined),
          };
    case 'received':
      return {
        icon: <Wallet />,
        kind: t('{amount} sent to you', { amount: gigMoney(item.amount, item.currency) }),
        title: item.title || t('Untitled Event'),
        meta: [shortDate(item.date), item.reminder ? t('Still waiting for your “Received”') : '']
          .filter(Boolean)
          .join(' · '),
        tone: 'muted',
        action: t('Confirm'),
        onAction: () => h.onPay(item.eventId, item.date ?? undefined),
      };
    case 'notArrived':
      return {
        icon: <Wallet />,
        title: item.name || t('Member'),
        kind: t('Says it hasn’t arrived · {date}', { date: shortDate(item.since.slice(0, 10)) }),
        meta: [gigMoney(item.amount, item.currency), item.title || t('Untitled Event')].join(' · '),
        tone: 'muted',
        action: t('Open', { context: 'verb' }),
        onAction: () => h.onPay(item.eventId, item.date ?? undefined),
      };
    case 'unconfirmed':
      return {
        icon: <Wallet />,
        title: item.title || t('Untitled Event'),
        kind: item.userIds.length === 1 ? t('1 payout not received yet') : t('{count} payouts not received yet', { count: item.userIds.length }),
        meta: [gigMoney(item.total, item.currency), shortDate(item.date)].filter(Boolean).join(' · '),
        tone: 'muted',
        action: t('Open', { context: 'verb' }),
        onAction: () => h.onPay(item.eventId, item.date ?? undefined),
      };
    case 'vote':
      return {
        icon: <Poll />,
        // The poll's own title: with two polls open (or on the Duo's Band desk) it says which.
        kind: [t('Rehearsal poll'), item.bandName].filter(Boolean).join(' · '),
        title: item.title || t('Pick a rehearsal date'),
        meta: [
          item.invited ? t('{answered} of {total} answered', { answered: item.voted, total: item.invited }) : '',
          item.closesAt ? t('Closes {day}', { day: weekday(item.closesAt) }) : '',
        ]
          .filter(Boolean)
          .join(' · '),
        tone: 'rehearsal',
        action: t('Vote'),
        subject: item.title || undefined,
        onAction: () => h.onVote(item.pollId),
        body: h.renderPoll?.(item.pollId) ?? undefined,
      };
    case 'lock':
      return {
        icon: <Poll />,
        kind: t('Lock in a rehearsal date'),
        title: item.title || t('Rehearsal poll'),
        meta: [item.closed ? t('Voting closed') : '', item.invited ? t('{answered} of {total} answered', { answered: item.voted, total: item.invited }) : ''].filter(Boolean).join(' · '),
        tone: 'rehearsal',
        action: t('Lock in'),
        onAction: () => h.onVote(item.pollId),
      };
    case 'proposal':
      return {
        icon: <Poll />,
        kind: [t('Rehearsal proposal'), item.bandName].filter(Boolean).join(' · '),
        title: item.title || t('Rehearsal proposal'),
        meta: '',
        tone: 'rehearsal',
        action: t('Build poll'),
        onAction: () => h.onBuildPoll(item.pollId),
      };
    case 'todo': {
      const title = item.count === 1 ? item.first.title : t('{count} to-dos', { count: item.count });
      // Of several, only what is late is told; the page has each one's day.
      const by = item.count === 1 ? item.first.due : item.late;
      const due = !by ? '' : t(by < todayLocal() ? 'Was due {date}' : 'Due {date}', { date: shortDate(by) });
      return {
        icon: <ListChecks />,
        kind: t('To-do'),
        title,
        meta: [item.event.title, due || shortDate(item.event.date)].filter(Boolean).join(' · '),
        tone: eventTone(item.event.type),
        action: t('Open', { context: 'verb' }),
        // "3 to-dos" on two gigs would read the same.
        subject: [title, item.event.title].filter(Boolean).join(', '),
        onAction: () => openAt(item.event.id, { kind: 'todo', id: item.first.id }, () => h.onOpenEvent(item.event.id, item.event.date ?? undefined)),
      };
    }
    case 'owing': {
      const c = item.client;
      return {
        icon: <Wallet />,
        // Late only from a due date the client was sent; before that, money still to collect.
        kind: c.state !== 'late' ? t('Still to collect') : c.daysLate === 1 ? t('{count} day late', { count: 1 }) : t('{count} days late', { count: c.daysLate }),
        title: c.client || c.title || t('Untitled Event'),
        meta: [
          gigMoney(c.due, c.currency ?? undefined),
          c.client ? c.title : '',
          item.others.length === 0 ? '' : item.others.length === 1 ? t('1 more client hasn’t paid') : t('{count} more clients haven’t paid', { count: item.others.length }),
          !item.unsettled ? '' : item.unsettled === 1 ? t('1 more not settled') : t('{count} more not settled', { count: item.unsettled }),
        ].filter(Boolean).join(' · '),
        tone: c.state === 'late' ? 'danger' : 'muted',
        action: askWord(c, t),
        onAction: () => h.onAskClient?.(c),
      };
    }
    case 'seriesEnds':
      // Owner request Dec 15: two weeks before a series ends, admins extend it.
      return {
        icon: <Repeat />,
        kind: t('This series ends {date}', { date: shortDate(item.lastDate) }),
        title: item.title || t('Untitled Event'),
        meta: '',
        tone: 'rehearsal',
        action: h.onExtendSeries ? t('Extend') : t('Open', { context: 'verb' }),
        onAction: () => (h.onExtendSeries ? h.onExtendSeries(item.eventId) : h.onOpenEvent(item.eventId)),
      };
    case 'out': {
      const [one] = item.people;
      const gone = item.people.filter(hasLeft);
      const cant = item.people.filter((p) => !hasLeft(p));
      const asked = item.asked ?? [];
      const sub = asked[0]?.name.split(' ')[0];
      const waiting = asked.length === 0 ? '' : asked.length > 1 ? t('{count} subs asked, no yes yet', { count: asked.length }) : asked[0].maybe ? t('{name} will confirm later', { name: sub }) : t('Asked {name}, no answer yet', { name: sub });
      return {
        icon: <Users />,
        title: item.event.title || t('Untitled Event'),
        kind: absentLine(gone.map((p) => p.name.split(' ')[0]), cant.length > 1 ? t("{count} can't make it", { count: cant.length }) : !cant.length ? '' : cant[0].me ? t("You can't make it") : t("{name} can't make it", { name: cant[0].name.split(' ')[0] }), t),
        meta: [waiting, shortDate(item.event.date), clockRange(item.event.start, item.event.end), item.event.place].filter(Boolean).join(' · '),
        tone: eventTone(item.event.type),
        // Everybody's place has somebody to wait for: nothing to find, but others can still be asked there.
        action: waiting && !item.unasked ? t('Open', { context: 'verb' }) : t('Find a sub', { context: 'button' }),
        onAction: () => openAt(item.event.id, { kind: 'lineup', id: one.userId, parts: [FIND_SUB] }, () => h.onOpenEvent(item.event.id, item.event.date ?? undefined)),
      };
    }
    case 'lineup':
      return {
        icon: <Users />,
        title: item.event.title || t('Untitled Event'),
        kind:
          item.pending.length === 1
            ? t("{name} hasn't answered", { name: item.pending[0].split(' ')[0] })
            : t("{count} haven't answered", { count: item.pending.length }),
        meta: [shortDate(item.event.date), clockRange(item.event.start, item.event.end), item.event.place].filter(Boolean).join(' · '),
        tone: eventTone(item.event.type),
        action: t('Open', { context: 'verb' }),
        onAction: () => openAt(item.event.id, { kind: 'lineup' }, () => h.onOpenEvent(item.event.id, item.event.date ?? undefined)),
      };
    case 'residency_end':
      return {
        icon: <Calendar />,
        title: item.title || t('Untitled Event'),
        kind: item.days <= 0 ? t('This residency ends tonight: extend?') : item.days === 1 ? t('This residency ends tomorrow: extend?') : t('This residency ends in {n} days: extend?', { n: item.days }),
        meta: shortDate(item.last),
        tone: 'gig',
        action: t('Extend'),
        onAction: () => h.onOpenResidency?.(item.seriesId),
      };
    case 'suggestions':
      return {
        icon: <ListMusic />,
        kind: t('Suggestions from members'),
        title: item.count === 1 ? t('1 to review') : t('{count} to review', { count: item.count }),
        meta: '',
        tone: 'muted',
        action: t('Open', { context: 'verb' }),
        onAction: () => h.onReviewSuggestions?.(),
      };
    case 'quote': {
      // The Quotes list's own words, state and button (lib/quoteTurn).
      const { state, step } = item.turn;
      const title = item.title || item.client || t('Quote');
      return {
        icon: state === 'question' ? <MessageCircle /> : step === 'balance' ? <Wallet /> : step === 'match' || step === 'renew' ? <Calendar /> : step === 'gig' ? <FileText /> : <Send />,
        kind: quoteStateText(state, t),
        title,
        meta: [
          item.owed ? gigMoney(item.owed.due, item.owed.currency ?? undefined) : '',
          item.client !== title ? item.client : '',
          step === 'remind' && item.sentAt ? t('sent {date}', { date: dateName(new Date(item.sentAt), { month: 'short', day: 'numeric' }) }) : shortDate(item.date),
        ].filter(Boolean).join(' · '),
        tone: 'quote',
        action: quoteStepLabel(item.turn, t) ?? t('Open', { context: 'verb' }),
        // What the same button does in Quotes. The balance opens here; the rest of a price raised after it was paid is on the
        // quote's own sheet (asking for it from here is a message of the admin's, under another word).
        onAction: () => (item.owed && !item.owed.rest && h.onAskClient ? h.onAskClient(item.owed) : h.onOpenQuote?.(item.quoteId, item.turn)),
      };
    }
    case 'plugIn':
      return {
        icon: <Mic2 />,
        kind: [t('Input list'), item.bandName].filter(Boolean).join(' · '),
        title: t('How do you plug in?'),
        meta: item.words,
        tone: 'muted',
        action: t('Answer'),
        onAction: () => h.onPlugIn?.(item.noticeId),
      };
    case 'practise':
      return {
        icon: <Music />,
        kind: t('To practice'),
        title: item.title || t('Song'),
        meta: item.asked ? [item.asked.by, item.asked.words].filter(Boolean).join(': ') : [
          item.notes === 1 ? t('1 note') : t('{count} notes', { count: item.notes }),
          t('From the rehearsal of {date}', { date: shortDate(item.lastDate) }),
        ].join(' · '),
        tone: 'rehearsal',
        action: t('Open', { context: 'verb' }),
        onAction: () => h.onPractise(item.songId, item.title),
      };
  }
}

/**
 * What leads the row instead of an icon: the day it is about, as
 * in Coming up. An icon only where there is no such fact.
 */
type Lead = { day: string } | null;
const leadOf = (item: TurnItem): Lead => {
  switch (item.kind) {
    case 'sub':
    case 'rsvp':
    case 'out':
    case 'lineup':
      return item.event.date ? { day: item.event.date } : null;
    case 'todo': {
      const by = item.count === 1 ? item.first.due ?? item.event.date : item.late ?? item.event.date;
      return by ? { day: by } : null;
    }
    case 'hold':
    case 'confirmed':
    case 'untold':
    case 'quote':
    case 'payout':
    case 'received':
    case 'unconfirmed':
      return item.date ? { day: item.date } : null;
    case 'seriesEnds':
      return { day: item.lastDate };
    case 'residency_end':
      return { day: item.last };
    default:
      return null;
  }
};
/** The amount a row is about, when money is what waits. */
const amountOf = (item: TurnItem): string | null =>
  item.kind === 'payout' || item.kind === 'unconfirmed' ? gigMoney(item.total, item.currency) : item.kind === 'received' ? gigMoney(item.amount, item.currency) : item.kind === 'owing' ? gigMoney(item.client.due, item.client.currency ?? undefined) : item.kind === 'quote' && item.owed ? gigMoney(item.owed.due, item.owed.currency ?? undefined) : null;

const RowLead: React.FC<{ lead: { day: string } }> = ({ lead }) => {
  const d = parseLocalDate(lead.day);
  if (isNaN(d.getTime())) return null;
  return (
    <span aria-hidden data-date-col className="w-11 shrink-0 self-start pt-0.5 flex flex-col items-center gap-1 leading-none">
      <span className="bw-label-xs text-muted-foreground">{dateName(d, { month: 'short' })}</span>
      <span className="[font-family:var(--font-display)] font-bold text-[28px] leading-none tracking-[-0.03em] tabular-nums">{String(d.getDate()).padStart(2, '0')}</span>
    </span>
  );
};

/** The facts without the day, when it leads the row already. */
const withoutDay = (meta: string, lead: Lead): string => (lead ? meta.split(' · ').filter((x) => x !== shortDate(lead.day) && x !== holdDay(lead.day)).join(' · ') : meta);

const FIRST_DAY = 56;

/** Where a row that asks for an answer would take them; '' for the others. */
const goToOf = (item: TurnItem): string => (item.kind === 'rsvp' || item.kind === 'sub' ? item.event.goTo : item.kind === 'hold' ? item.goTo : '') ?? '';

/** The first thing that waits, large: its day in dots, or the money. */
const FirstHead: React.FC<{ item: TurnItem; row: RowView; lead: Lead }> = ({ item, row, lead }) => {
  const amount = amountOf(item);
  const meta = withoutDay(row.meta, lead);
  const kind = (
    <span className="flex items-center gap-2 bw-label-xs text-muted-foreground">
      <span aria-hidden data-tone={row.tone} className={cn('w-2 h-2 rounded-full shrink-0', TONE_DOT[row.tone])} />
      <span className="flex-1 min-w-0" data-part="kind">{row.kind}</span>
      {(row.ask || row.body) && <ChevronRight className="w-4 h-4 shrink-0" aria-hidden />}
    </span>
  );
  // A question about a day has no other name: the day is its title.
  const named = row.title !== (lead ? holdDay(lead.day) : '');
  return (
    <span className="flex-1 min-w-0 flex flex-col gap-3.5">
      {kind}
      {amount ? <DotText text={amount} size={56} air={1.5} /> : lead ? <BigDate date={lead.day} size={FIRST_DAY} plain /> : null}
      {(named || meta) && (
        <span className="flex flex-col gap-1.5">
          {named && <FitText as="span" text={row.title} sizes={[28, 24, 20]} maxLines={2} wholeWords className="bw-display !leading-[0.95]" data-part="title" />}
          {meta && <MetaLine text={meta} className="bw-label-sm text-muted-foreground" />}
        </span>
      )}
    </span>
  );
};

const RowHead: React.FC<{ row: RowView; lead?: Lead }> = ({ row, lead }) => (
  <>
    {lead ? <RowLead lead={lead} /> : <span
      aria-hidden
      className="w-11 h-11 rounded-full bg-background/60 dark:bg-black/25 flex items-center justify-center shrink-0 [&_svg]:w-5 [&_svg]:h-5"
    >
      {row.icon}
    </span>}
    <span className="flex-1 min-w-0 flex flex-col gap-1">
      <span className="flex items-center gap-2 bw-label-xs text-muted-foreground">
        <span aria-hidden data-tone={row.tone} className={cn('w-2 h-2 rounded-full shrink-0', TONE_DOT[row.tone])} />
        <span className="min-w-0 [overflow-wrap:break-word]" data-part="kind">{row.kind}</span>
      </span>
      <span className={cn(ROW_TITLE, '[overflow-wrap:break-word]')} data-part="title">{row.title}</span>
      {row.meta && <MetaLine wholeWords text={row.meta} className="bw-label-sm text-muted-foreground" />}
    </span>
  </>
);

/** The night a yes would take: another date of mine on it is read before the answers (walk C4). */
const nightOf = (item: TurnItem): React.ComponentProps<typeof AlsoOn> | null =>
  item.kind === 'hold'
    ? { eventId: item.eventId, date: item.date, bandName: item.bandName }
    : item.kind === 'rsvp' && !item.event.seriesId
      ? { eventId: item.event.id, date: item.event.date, bandId: item.event.bandId, bandName: item.bandName }
      : item.kind === 'sub'
        ? { eventId: `sub-${item.requestId}`, date: item.event.date, bandName: item.bandName }
        : null;

const TurnRow: React.FC<{ item: TurnItem; first: boolean; isAdmin: boolean; handlers: YourTurnHandlers; calm?: boolean; /** The one row that asks where they start from. */ askStart?: boolean; /** The to-do a notification is about: its row is lit. */ lit?: string }> = ({ item, first, isAdmin, handlers, calm, askStart, lit }) => {
  const row = useRow(item, isAdmin, handlers);
  const given = useGivenAnswers();
  const night = nightOf(item);
  // A tap anywhere on the row does what its button says (owner, 11 Dec); on a question, it opens the facts.
  const card = useCardOpen(row.onAction);
  // Large only when it has a day or an amount to be large with.
  const lead = leadOf(item);
  const large = !calm && first && (!!lead || !!amountOf(item));
  // The payout's button has three words: beside the amount, under the name; under the amount too where that has no room (German at 360).
  // So do a quote's longer one ("Check the date") and the clients' ("Request balance"), or the state and the name go in pieces.
  const longStep = item.kind === 'owing' || (item.kind === 'payout' && isAdmin) || (item.kind === 'quote' && ['match', 'balance'].includes(item.turn.step ?? ''));
  const under = !large && longStep;
  // How far, where they are asked if they can play: with the facts, beside the place.
  const goTo = goToOf(item);
  const travel = useTravel(goTo);
  const meta = [withoutDay(row.meta, lead), travel].filter(Boolean).join(' · ');
  const head = large ? <FirstHead item={item} row={{ ...row, meta }} lead={lead} /> : <RowHead row={{ ...row, meta: under ? '' : meta }} lead={lead} />;
  if (row.ask || row.body) {
    return (
      <li {...card} className={cn('flex flex-col @min-[560px]:flex-row @min-[560px]:items-center', large ? 'p-5 gap-4' : 'px-5 pt-3 gap-3 pb-4')} data-turn={item.kind} data-state={item.kind === 'quote' ? item.turn.state : undefined}>
        <button
          type="button"
          data-card-primary
          onClick={row.onAction}
          className="flex-1 min-w-0 min-h-11 flex items-center gap-3 text-left rounded-[16px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          {head}
          {!large && <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />}
        </button>
        <div className="min-w-0 @min-[560px]:w-[280px] @min-[560px]:shrink-0 flex flex-col gap-2.5">
          {night && row.ask && givenFor(given, row.ask.eventId)?.answer !== 'no' && <AlsoOn {...night} />}
          {row.ask ? (
            <AnswerPair
              strong
              ask={row.ask.kind}
              subject={row.subject ?? row.title}
              given={givenFor(given, row.ask.eventId)}
              onAnswer={row.ask.onAnswer}
              onUndo={() => undoAnswer(row.ask!.eventId)}
              onNote={row.ask.onNote}
              repeats={row.ask.repeats}
            />
          ) : (
            row.body
          )}
          {/* Under the answer, the next step: over it, it pushed the two buttons under the menu. Asked once: every other row
              has it as soon as there is a start. */}
          {askStart && <TravelLine askOnly to={goTo} className="text-muted-foreground -my-1" />}
        </div>
      </li>
    );
  }
  return (
    <li {...card} className={cn('flex flex-wrap items-center gap-x-3 min-h-[72px] px-5', large ? 'py-5' : 'py-3', under && 'pb-2.5', under ? 'gap-y-2' : large ? 'gap-y-4' : 'gap-y-3')} data-turn={item.kind} data-state={item.kind === 'quote' ? item.turn.state : undefined} {...(lit === undefined ? {} : spot('todo', undefined, lit))}>
      {/* As wide as the longest word at least: with large text the button goes under, instead of splitting it. */}
      {/* A button of three words goes under where it has no room, not beside a name cut in two. */}
      <span className={cn('grow shrink min-w-0 max-w-full flex items-center gap-3', large || under ? 'basis-full' : 'basis-[min-content]')}>
        {head}
      </span>
      {night && <AlsoOn {...night} className={cn('basis-full', !large && 'ml-14')} />}
      {under && <MetaLine text={meta} className="flex-[1_1_calc(7rem*var(--bw-text-scale,1))] min-w-0 ml-14 bw-label-sm text-muted-foreground" />}
      <button
        type="button"
        data-card-primary
        onClick={row.onAction}
        // The row's subject is in the name: "Pay: Summer Fest Opening, Payouts due".
        aria-label={`${row.action}: ${row.subject ?? row.title}, ${row.kind}`}
        className={cn(
          'shrink-0 min-h-11 min-w-11 px-4 rounded-full',
          // Under the large one it is as wide as the card, as the answers are.
          large ? 'w-full bw-button-sm' : 'ml-auto bw-label-sm whitespace-nowrap',
          'transition-transform active:scale-[var(--press-scale,0.97)]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
          // The page's one main action, in lime; on the day of a gig that is Live.
          first && !calm ? 'bg-accent text-accent-foreground' : 'border-[1.5px] border-foreground/40 text-foreground',
        )}
      >
        {row.action}
      </button>
    </li>
  );
};

/** Which of the to-dos asked for this row holds ('': whichever it is); undefined: none. */
const askedTodo = (item: TurnItem, ask: SpotFocus): string | undefined =>
  item.kind !== 'todo' ? undefined : ask.parts ? ask.parts.find((id) => (item.ids ?? [item.first.id]).includes(id)) : '';

/** In two columns the first card starts level with Next up's, whose name has a link beside it. */
const BESIDE = '[[data-home-columns="2"]_&]:min-h-11';

export const YourTurnList: React.FC<{
  items: TurnItem[];
  isAdmin: boolean;
  handlers: YourTurnHandlers;
  /** Rows shown before "n more" (phone); omit to show all (iPad). */
  limit?: number;
  className?: string;
  /** Something that could wait on me could not be read: never "all caught up". */
  unread?: boolean;
  /** Still being read the first time: nothing is said yet. */
  waiting?: boolean;
  onRetry?: () => void;
  /** Something else is the page's large thing (the day of a gig): none here. */
  calm?: boolean;
}> = ({ items, isAdmin, handlers, limit, className, unread, waiting, onRetry, calm }) => {
  const t = useT();
  const [all, setAll] = React.useState(false);
  const headingId = React.useId();
  // To-dos a notification opened Home for: never behind "more", also when the list comes late.
  const ask = useSpotAsk('todo');
  const asked = ask && !ask.scope && !ask.id ? ask : null;
  const wanted = React.useRef<SpotFocus | null>(null);
  React.useEffect(() => {
    if (asked) wanted.current = asked;
    const at = wanted.current ? items.findIndex((i) => askedTodo(i, wanted.current!) !== undefined) : -1;
    if (at < 0) return;
    if (limit && items.some((i, n) => n >= limit && askedTodo(i, wanted.current!) !== undefined)) setAll(true);
    wanted.current = null;
  }, [asked, items, limit]);
  const shown = all || !limit ? items : items.slice(0, limit);
  const hidden = items.length - shown.length;
  // Answered on the row (a sub's gig and a residency are answered on their page, which asks it there).
  const asksStart = handlers.onAnswer ? shown.findIndex((i) => i.kind !== 'sub' && !!goToOf(i) && !(i.kind === 'rsvp' && i.event.seriesId)) : -1;
  const couldNotCheck = unread && <LoadFailed compact message={t('Couldn’t check what’s waiting for you.')} noSignal={t('No signal. Anything else waiting for you shows when it’s back.')} onRetry={onRetry} />;
  if (!items.length && unread) {
    return (
      <section className={cn('flex flex-col gap-3', className)} aria-labelledby={headingId} data-testid="your-turn">
        <HomeLabel id={headingId} turn className={BESIDE}>
          {t('Your turn')}
        </HomeLabel>
        {couldNotCheck}
      </section>
    );
  }
  if (!items.length && waiting) return null;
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
      <HomeLabel id={headingId} turn className={BESIDE}>
        {/* The bare words are the Academy's label for this list (Home, Band desk, My money). */}
        {t('Your turn')} · <RollNumber value={items.length} />
      </HomeLabel>
      <ul className="@container rounded-[24px] bg-card text-card-foreground overflow-hidden divide-y divide-border">
        {shown.map((item, i) => (
          <TurnRow key={item.id} item={item} first={i === 0} isAdmin={isAdmin} handlers={handlers} calm={calm} askStart={i === asksStart} lit={asked ? askedTodo(item, asked) : undefined} />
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
