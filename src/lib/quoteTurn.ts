/**
 * 2.0: where a quote stands and whose turn it is, one rule for the Quotes list.
 *
 * Five groups, in the order the list shows them: what waits for the band, what
 * waits for the client, drafts, booked, closed. Each quote has one state (its
 * plain words are in quoteStateText) and at most one next step.
 *
 * `signals` is what the quote's row alone does not say: the client's page and
 * the gig (lib/services/quoteSignals). Not read (offline): the state comes from
 * the quote's own status, and nothing is claimed about a message, a deposit or
 * a gig nobody read.
 */
import { shownQuoteStatus } from '@/lib/quoteExpiry';
import { balanceToAskAgain } from '@/lib/quoteBalance';
import { quoteDepositPercent } from '@/lib/services/quoteMath';
import { parseLocalDate, toLocalDateString, todayLocal } from '@/lib/dates';
import { hasPlayed } from '@/lib/gigTiming';
import { paidGap, paidGigOf, type PaidGap } from '@/lib/paidAmount';
import type { Quote } from '@/app/data/quotes';

export type QuoteGroup = 'turn' | 'waiting' | 'drafts' | 'booked' | 'closed';
export const QUOTE_GROUPS: QuoteGroup[] = ['turn', 'waiting', 'drafts', 'booked', 'closed'];

export type QuoteStateKey =
  | 'draft'
  | 'new_client'
  | 'question'
  | 'changed'
  | 'expired'
  | 'link_off'
  | 'gig_apart'
  | 'sent'
  | 'sent_today'
  | 'opened'
  | 'discussing'
  | 'replied'
  | 'no_gig'
  | 'gig_waiting'
  | 'gig_cancelled'
  | 'deposit_due'
  | 'balance_due'
  | 'balance_asked'
  | 'balance_again'
  | 'deposit_received'
  | 'paid'
  | 'rest_due'
  | 'not_settled'
  | 'change_asked'
  | 'accepted'
  | 'declined'
  | 'past'
  | 'archived';

export type QuoteNextStep = 'send' | 'reply' | 'update' | 'renew' | 'link' | 'match' | 'remind' | 'gig' | 'deposit' | 'balance';

export interface QuoteSignals {
  /** The client's last message, still without an answer. */
  question: string | null;
  /** The band had the last word. */
  replied: boolean;
  viewedAt: string | null;
  /** The quote changed after it was last sent: the client was not told. */
  changed: boolean;
  /** It went to another client: the new one has nothing yet. */
  newClient: boolean;
  linkOff: boolean;
  /** The last time the band wrote to the client: a send, a reminder or a reply. */
  toldAt: string | null;
  gig: 'none' | 'pending' | 'confirmed' | 'cancelled' | 'unknown';
  gigDate: string | null;
  /** Its times: a show still on after midnight is not "played". */
  gigStart?: string | null;
  gigEnd?: string | null;
  depositReceived: boolean | null;
  balanceAsked: boolean;
  /** 352: asked, then they said yes to another price: the rest is to ask again. */
  balanceAgain?: boolean;
  paid: boolean | null;
  /** Marked paid, then the gig's price changed (338). */
  gap?: PaidGap | null;
  /** 352: the client was asked about a change of what they accepted, and hasn't answered. */
  changeAsked?: boolean;
  /** Its gig is on another day or at another time: the client can't accept it until they match (266). */
  gigApart?: boolean;
}

export interface QuoteLinkLike {
  status: string | null;
  first_viewed_at: string | null;
  revoked_at: string | null;
  balance_sent_at?: string | null;
  balance_paid_at?: string | null;
  /** What the balance they were sent leaves to pay; the demo gives the row whole. */
  balance_left?: string | number | null;
  balance_sent?: { amount?: number } | null;
  /** The change's own status (352); absent: none, or a database before it. */
  change_status?: string | null;
  /** The demo gives the row whole. */
  change?: { status?: string } | null;
}
/** A line of the quote's history, oldest first. */
export interface QuoteLineLike {
  kind: string;
  body: string | null;
  created_at: string;
}

const TOLD = new Set(['sent', 'resent', 'reminded', 'band_reply']);

/** From the client's page, the quote's history and its gig, as they were read. */
export function signalsOf(
  link: QuoteLinkLike | null,
  activity: readonly QuoteLineLike[],
  gig: { status?: string | null; event_date?: string | null; start_time?: string | null; time?: string | null; end_time?: string | null } | null,
  money: { deposit_paid?: unknown; payment_status?: unknown; paid_amount?: unknown; deposit_received?: unknown } | null,
): QuoteSignals {
  let question: string | null = null;
  let replied = false;
  let lastSend = -1;
  let lastUpdate = -1;
  let moved = false;
  let toldAt: string | null = null;
  activity.forEach((a, i) => {
    if (TOLD.has(a.kind)) toldAt = a.created_at;
    if (a.kind === 'client_message') {
      question = a.body || '';
      replied = false;
    } else if (a.kind === 'band_reply') {
      question = null;
      replied = true;
    } else if (a.kind === 'updated') lastUpdate = i;
    else if (a.kind === 'link_rotated') {
      // The conversation was the previous client's.
      if (a.body === 'recipient_changed') {
        moved = true;
        toldAt = null;
        question = null;
        replied = false;
      }
    } else if (a.kind === 'sent' || a.kind === 'resent' || a.kind === 'reminded') {
      lastSend = i;
      // The quote sent again after the question is an answer; a reminder is not.
      if (question !== null && a.kind !== 'reminded') {
        question = null;
        replied = true;
      }
    }
  });
  const status = String(gig?.status || '').toLowerCase();
  // A database before 338 has no amounts: paid is paid.
  const gap = money && money.paid_amount !== undefined ? paidGap(paidGigOf(money as Record<string, unknown>, money.deposit_received)) : null;
  return {
    question: question === null ? null : question || '…',
    replied,
    viewedAt: link?.first_viewed_at ?? null,
    changed: !!link && link.status !== 'draft' && lastUpdate > lastSend,
    newClient: !!link && link.status === 'draft' && moved,
    linkOff: !!link?.revoked_at,
    toldAt,
    gig: !gig ? 'none' : status === 'cancelled' || status === 'canceled' ? 'cancelled' : status === 'confirmed' || status === 'completed' ? 'confirmed' : 'pending',
    gigDate: gig?.event_date ?? null,
    ...(gig?.end_time ? { gigStart: gig.start_time || gig.time || null, gigEnd: gig.end_time } : {}),
    depositReceived: money ? money.deposit_paid === true : null,
    balanceAsked: !!link?.balance_sent_at,
    ...(balanceToAskAgain(link && { ...link, balance_sent: link.balance_sent ?? { amount: Number(link.balance_left) } }) ? { balanceAgain: true } : {}),
    paid: link?.balance_paid_at ? true : money ? String(money.payment_status || '') === 'paid' : null,
    ...(gap ? { gap } : {}),
    ...((link?.change_status ?? link?.change?.status) === 'asked' ? { changeAsked: true } : {}),
  };
}

export interface QuoteTurn {
  group: QuoteGroup;
  state: QuoteStateKey;
  step: QuoteNextStep | null;
}

type QuoteLike = Pick<Quote, 'status' | 'validUntil' | 'eventDate' | 'depositRequired' | 'depositPercentage'> & Partial<Quote>;

const ymd = (d: unknown) => {
  const s = String(d ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

/** A client gets a few days to answer; a quote about to run out is worth a word sooner, never the day it was sent. */
const REMIND_AFTER = 3;
const RUNS_OUT_IN = 2;
const daysBetween = (a: string, b: string) => Math.round((parseLocalDate(b).getTime() - parseLocalDate(a).getTime()) / 86_400_000);
const dayOf = (at: unknown): string | null => {
  const d = at ? new Date(String(at)) : null;
  return d && !isNaN(d.getTime()) ? toLocalDateString(d) : null;
};

/** The hours that say when the quote's show is over: its gig's, or its own while it has none. */
export const quoteShow = (q: QuoteLike, signals?: QuoteSignals | null) => ({
  date: ymd(signals?.gigDate) ?? ymd(q.eventDate) ?? undefined,
  ...(signals?.gigDate ? { start: signals.gigStart, end: signals.gigEnd } : { start: q.eventTimeStart, end: q.eventTimeEnd }),
  band: q.bandId,
});

/** `now`: the clock, for a show still on after midnight. Asked about a given `today` alone, a gig of the day before has been played. */
export function quoteTurn(q: QuoteLike, signals?: QuoteSignals | null, onDay?: string, now: Date | undefined = onDay ? undefined : new Date()): QuoteTurn {
  const today = onDay ?? todayLocal();
  const status = shownQuoteStatus(String(q.status || 'DRAFT').toUpperCase(), q.validUntil, today);
  const show = quoteShow(q, signals);
  const day = show.date;
  const past = !!day && day < today;
  const played = past && (!now || hasPlayed(show, now));
  switch (status) {
    case 'DRAFT':
      return { group: 'drafts', state: signals?.newClient ? 'new_client' : 'draft', step: past ? 'renew' : 'send' };
    case 'DECLINED':
      return { group: 'closed', state: 'declined', step: null };
    case 'ARCHIVED':
      return { group: 'closed', state: 'archived', step: null };
    case 'ACCEPTED': {
      if (!signals || signals.gig === 'unknown') return { group: 'booked', state: 'accepted', step: null };
      if (signals.gig === 'cancelled') return { group: 'closed', state: 'gig_cancelled', step: null };
      // The same words as the gig, Money and Home.
      if (signals.paid && signals.gap?.owed) return { group: played ? 'turn' : 'booked', state: 'rest_due', step: played ? 'balance' : null };
      if (signals.paid && signals.gap?.unsettled) return { group: 'turn', state: 'not_settled', step: 'balance' };
      if (signals.paid) return { group: played ? 'closed' : 'booked', state: 'paid', step: null };
      const asked = q.depositRequired !== false && quoteDepositPercent(q as Quote) > 0;
      // The gig first: without it the musicians know nothing and the deposit has nowhere to go.
      if (signals.gig === 'none') return { group: 'turn', state: 'no_gig', step: 'gig' };
      if (signals.gig === 'pending') return { group: 'turn', state: 'gig_waiting', step: 'gig' };
      // A deposit over the price of now: said before any balance is asked.
      if (signals.gap?.unsettled) return { group: 'turn', state: 'not_settled', step: 'balance' };
      // Until they answer, the deposit and the balance are still the ones of before.
      if (signals.changeAsked) return { group: 'waiting', state: 'change_asked', step: null };
      if (signals.balanceAgain) return { group: 'turn', state: 'balance_again', step: 'balance' };
      if (played) {
        return signals.balanceAsked
          ? { group: 'waiting', state: 'balance_asked', step: 'balance' }
          : { group: 'turn', state: 'balance_due', step: 'balance' };
      }
      if (signals.balanceAsked) return { group: 'waiting', state: 'balance_asked', step: 'balance' };
      if (asked && signals.depositReceived === false) return { group: 'waiting', state: 'deposit_due', step: 'deposit' };
      return { group: 'booked', state: signals.depositReceived ? 'deposit_received' : 'accepted', step: null };
    }
    default:
      break;
  }
  // The gig's day went by without an answer: nothing is left to do about it.
  if (past) return { group: 'closed', state: 'past', step: null };
  if (signals?.question) return { group: 'turn', state: 'question', step: 'reply' };
  if (status === 'EXPIRED') return { group: 'turn', state: 'expired', step: 'renew' };
  if (signals?.newClient) return { group: 'turn', state: 'new_client', step: 'send' };
  if (signals?.linkOff) return { group: 'turn', state: 'link_off', step: 'link' };
  // Before the update: nothing can go out while the two disagree.
  if (signals?.gigApart) return { group: 'turn', state: 'gig_apart', step: 'match' };
  if (signals?.changed) return { group: 'turn', state: 'changed', step: 'update' };
  const told = dayOf(signals?.toldAt) ?? dayOf(q.sentAt);
  const waited = told ? daysBetween(told, today) : REMIND_AFTER;
  const ends = ymd(q.validUntil);
  const remind = waited >= REMIND_AFTER || (waited > 0 && !!ends && daysBetween(today, ends) <= RUNS_OUT_IN) ? 'remind' : null;
  if (signals?.replied) return { group: 'waiting', state: 'replied', step: remind };
  if (status === 'NEGOTIATING') return { group: 'waiting', state: 'discussing', step: signals ? remind : null };
  if (status === 'VIEWED' || signals?.viewedAt) return { group: 'waiting', state: 'opened', step: remind };
  return { group: 'waiting', state: waited <= 0 ? 'sent_today' : 'sent', step: remind };
}

type T = (s: string, vars?: Record<string, string | number>) => string;

/** The state in plain words. */
export function quoteStateText(state: QuoteStateKey, t: T): string {
  switch (state) {
    case 'draft':
      return t('Not sent yet');
    case 'new_client':
      return t('New client, not sent yet');
    case 'question':
      return t('Asked you a question');
    case 'changed':
      return t('Changed, client not told');
    case 'expired':
      return t('Expired without an answer');
    case 'link_off':
      return t('Link turned off');
    case 'gig_apart':
      return t('Its gig has another date or time');
    case 'sent':
      return t('Sent, not opened yet');
    case 'sent_today':
      return t('Sent today, not opened yet');
    case 'opened':
      return t('Opened, no answer yet');
    case 'discussing':
      return t('Discussing it with you');
    case 'replied':
      return t('You replied, no answer yet');
    case 'no_gig':
      return t('Accepted, no gig yet');
    case 'gig_waiting':
      return t('Accepted, gig not confirmed');
    case 'gig_cancelled':
      return t('Accepted, gig canceled');
    case 'deposit_due':
      return t('Accepted, deposit not here yet');
    case 'balance_due':
      return t('Played, balance not asked');
    case 'balance_again':
      return t('New price, balance to ask again');
    case 'balance_asked':
      return t('Balance asked, not paid yet');
    case 'deposit_received':
      return t('Deposit received');
    case 'paid':
      return t('Paid in full');
    case 'rest_due':
      return t('Still to collect');
    case 'not_settled':
      return t('Not settled');
    case 'change_asked':
      return t('Change asked, no answer yet');
    case 'accepted':
      return t('Accepted');
    case 'declined':
      return t('Declined');
    case 'past':
      return t('Date passed without an answer');
    case 'archived':
      return t('Archived');
  }
}

/** The next step's button. */
export function quoteStepLabel(turn: QuoteTurn, t: T): string | null {
  switch (turn.step) {
    case 'send':
      return t('Send');
    case 'reply':
      return t('Reply');
    case 'update':
      return t('Send');
    case 'renew':
      return t('Renew');
    case 'link':
      return t('New link');
    case 'match':
      return t('Check the date');
    case 'remind':
      return t('Remind');
    case 'gig':
      return turn.state === 'no_gig' ? t('Create gig') : t('Confirm gig');
    case 'deposit':
      return t('Mark received');
    case 'balance':
      return ['balance_asked', 'rest_due', 'not_settled'].includes(turn.state) ? t('Open balance') : t('Request balance');
    default:
      return null;
  }
}

/** The quotes in their groups: what comes first is first in its group too. */
export function groupQuotes<Q extends QuoteLike & { id: string }>(
  quotes: readonly Q[],
  signals?: Record<string, QuoteSignals> | null,
  today?: string,
): { group: QuoteGroup; rows: { quote: Q; turn: QuoteTurn }[] }[] {
  const rows = quotes.map((quote) => ({ quote, turn: quoteTurn(quote, signals?.[quote.id] ?? null, today) }));
  const far = '9999-12-31';
  const byDay = (a: Q, b: Q) => (ymd(a.eventDate) ?? far).localeCompare(ymd(b.eventDate) ?? far);
  return QUOTE_GROUPS.map((group) => ({
    group,
    rows: rows
      .filter((r) => r.turn.group === group)
      .sort((a, b) =>
        group === 'closed'
          ? byDay(b.quote, a.quote)
          : // A client who asked comes before everything else.
            Number(b.turn.state === 'question') - Number(a.turn.state === 'question') || byDay(a.quote, b.quote),
      ),
  })).filter((g) => g.rows.length > 0);
}
