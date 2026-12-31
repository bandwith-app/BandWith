/**
 * Part U (U2.1): Home's "Your turn". One prioritised list of what is waiting
 * on the signed-in person, merged from data Home already has: their RSVPs,
 * possible gigs (date holds) to answer, payouts, rehearsal polls to vote on
 * (and proposals for admins), line-ups still waiting (admins), quotes with no
 * reply (admins), to-dos given to them (one row per event, below every answer
 * someone waits for) and songs to practise. Each item carries one action.
 * The quotes' rows are the Quotes list's own (lib/quoteTurn): what is the
 * band's turn there has its row here, with the same words. A quote accepted
 * comes first; members have "Date confirmed" (Close, 246).
 * The order is in lib/turnOrder (docs/lifecycles/home-order.md). Old quotes don't
 * fill Home: the list in Quotes keeps them, and their money the clients' row.
 * Pure: no React, no fetching, no strings (the row formats them).
 */
import { isGigType } from '@/lib/gigKind';
import { placeToReach } from '@/lib/placeToReach';
import { cantOn, nextICan } from './oneNight';
import { isQuoteExpired } from './quoteExpiry';
import { occurrenceOn } from './recurrenceSkips';
import { seriesEndingSoon } from './seriesEnds';
import type { OwingClient } from './moneyOverview';
import type { SubAsk } from './subHome';
import { hasPlayed, isGigOver, overAt, playedAt } from './gigTiming';
import { toLocalDateString } from './dates';
import { isPollOver, isVoteClosedByServer, pollDatesLeft } from './pollDates';
import { HOME_STAGES, SOON_DAYS, TURN_ORDER, type HomeStage, type TurnSlot } from './turnOrder';
import { quoteShow, quoteTurn, type QuoteSignals, type QuoteStateKey, type QuoteTurn } from './quoteTurn';

export type TurnKind = 'sub' | 'untold' | 'confirmed' | 'rsvp' | 'hold' | 'out' | 'received' | 'notArrived' | 'payout' | 'unconfirmed' | 'vote' | 'lock' | 'proposal' | 'todo' | 'owing' | 'suggestions' | 'seriesEnds' | 'lineup' | 'residency_end' | 'quote' | 'practise' | 'plugIn';

/** A quote's row goes by what waits: its gig to make, a client to answer, a client who can't answer as it is, the balance; a reminder last. */
type QuoteSlot = Extract<TurnSlot, `quote${string}`>;
const QUOTE_SLOT: Partial<Record<QuoteStateKey, QuoteSlot>> = { no_gig: 'quoteGig', gig_waiting: 'quoteGig', question: 'quoteQuestion', balance_due: 'quoteBalance', balance_again: 'quoteBalance' };

/** A quote about a day further back than this has no row of its own here. */
export const QUOTE_ROW_DAYS = 60;
/** The balances with a row of their own; the others are counted in the clients' one. */
export const BALANCE_ROWS = 3;
/** Waits for the band alone, with no day (so does a reminder to a client whose quote never runs out): once nobody touched it for QUOTE_ROW_DAYS it is only in Quotes. */
const LEFT_ALONE = new Set<QuoteStateKey>(['no_gig', 'gig_waiting', 'expired']);

const slotOf = (i: TurnItem): TurnSlot => (i.kind !== 'quote' ? i.kind : i.turn.group === 'turn' ? QUOTE_SLOT[i.turn.state] ?? 'quoteFix' : 'quoteRemind');

export interface TurnEvent {
  id: string;
  title: string;
  date: string | null;
  type: 'gig' | 'rehearsal' | 'personal' | 'other';
  /** 250: a night of a residency (one row stands for all its nights). */
  seriesId?: string;
  /** The band asking: a clash with its own dates needs no name. */
  bandId?: string;
  /** When and where, for a row that is answered as it is (My RSVPs only). */
  start?: string | null;
  end?: string | null;
  place?: string;
  /** One answer for all its dates. */
  repeats?: boolean;
  /** A gig's place as a route is asked for (lib/travel placeToReach). */
  goTo?: string;
}

export type TurnItem =
  // Another band asks me as a sub, or changed a gig I said yes to: answered in Sub gigs.
  | ({ kind: 'sub'; id: string; sortKey: string } & SubAsk)
  // An answer of mine that is saved, but the notice to the admins didn't go: they don't know yet.
  | { kind: 'untold'; id: string; eventId: string; title: string; date: string | null; sortKey: string }
  // 246, members: the date of an accepted quote (day, time, place; no money), until Close.
  | { kind: 'confirmed'; id: string; quoteId: string; date: string; place: string; time: string; bandName: string; sortKey: string }
  // possible: a gig not confirmed yet, an admin asked if they're free (members have a hold).
  | { kind: 'rsvp'; id: string; event: TurnEvent; possible?: boolean; /** The band asking, when it isn't the one on screen. */ bandName?: string; sortKey: string }
  | { kind: 'hold'; id: string; eventId: string; date: string; place: string; goTo?: string; time: string; bandName: string; sortKey: string }
  // currency: the gig's own (final total audit #4); absent: the band's.
  | { kind: 'payout'; id: string; eventId: string; title: string; date: string | null; total: number; people: number; locked?: boolean; sortKey: string; currency?: string }
  // M1: a payout sent to me, to confirm ("Received"); `reminder` once it has waited 3 days.
  | { kind: 'received'; id: string; eventId: string; title: string; date: string | null; amount: number; reminder: boolean; sortKey: string; currency?: string }
  // 254, admins: a musician says the pay we marked as sent hasn't arrived. One row each: it is a person waiting.
  | { kind: 'notArrived'; id: string; eventId: string; userId: string; name: string; title: string; date: string | null; amount: number; since: string; sortKey: string; currency?: string }
  // M1, admins: payouts sent 3 days ago or more that the musicians have not confirmed.
  | { kind: 'unconfirmed'; id: string; eventId: string; title: string; date: string | null; total: number; userIds: string[]; sortKey: string; currency?: string }
  | { kind: 'vote'; id: string; pollId: string; title: string; voted: number; invited: number; closesAt: string | null; bandName?: string; sortKey: string }
  /** Admins: a poll with votes in and nothing left for them to vote, or with its vote closed, to lock in a date. */
  | { kind: 'lock'; id: string; pollId: string; title: string; voted: number; invited: number; closed?: boolean; sortKey: string }
  | { kind: 'proposal'; id: string; pollId: string; title: string; bandName?: string; sortKey: string }
  /** Admins: a repeating rehearsal whose last date is within two weeks (owner request Dec 15). */
  | { kind: 'seriesEnds'; id: string; eventId: string; title: string; lastDate: string; sortKey: string }
  | { kind: 'lineup'; id: string; event: TurnEvent; pending: string[]; sortKey: string }
  /** Admins: who can't make a gig, with no sub yet for their place, however far off it is. `asked`: the subs still to answer; `unasked`: places nobody was asked for. */
  | { kind: 'out'; id: string; event: TurnEvent; people: { userId: string; name: string; me: boolean; left?: boolean }[]; asked?: AskedSub[]; unasked?: number; sortKey: string }
  // 250, admins: a residency's last night is two weeks away or less: extend?
  | { kind: 'residency_end'; id: string; seriesId: string; title: string; last: string; days: number; sortKey: string }
  // Admins: a quote whose turn is the band's, or whose client is worth a reminder, as the Quotes list says it.
  | { kind: 'quote'; id: string; quoteId: string; turn: QuoteTurn; title: string; client: string; date: string | null; /** When it went out: a reminder's row says it. */ sentAt: string | null; /** Its balance as Money has it (balance_due): the row opens the same sheet as there. */ owed: OwingClient | null; sortKey: string }
  // Admins: corrections, notes and new songs members suggested, still to review.
  | { kind: 'suggestions'; id: string; count: number; sortKey: string }
  // The to-dos given to me on one event: `first` is the one its page lights.
  | { kind: 'todo'; id: string; event: TurnEvent; count: number; /** Every one of them: a notification finds its row. */ ids?: string[]; first: { id: string; title: string; due: string | null }; /** The first due day that has passed. */ late: string | null; /** Its day and every due day have gone by. */ over?: boolean; sortKey: string }
  // Admins: the client whose money has waited longest (as in Money), and how many more owe. One row: the rest is in Money.
  | { kind: 'owing'; id: string; client: OwingClient; /** The rest of them, each with what is due. */ others: OwingClient[]; /** Prices to settle without a row of their own. */ unsettled?: number; sortKey: string }
  // "How do you plug in?" (361): the same question as in the inbox.
  | { kind: 'plugIn'; id: string; noticeId: string; bandName: string; words: string; sortKey: string }
  | { kind: 'practise'; id: string; songId: string; title: string; notes: number; lastDate: string; sortKey: string; asked?: { by: string; words: string | null } };

/** A sub asked for a place, with no yes or no yet (`maybe`: they said they will confirm). */
export interface AskedSub {
  name: string;
  maybe: boolean;
}

/** A member's place on a gig. */
export const coveredKey = (eventId: string, userId: string) => `${eventId}:${userId}`;

export interface YourTurnInput {
  /** What the person's other bands ask: their own answer on a gig or a rehearsal, their vote (lib/otherBands). */
  elsewhere?: {
    events: Array<YourTurnInput['events'][number] & { bandName: string }>;
    polls: Array<NonNullable<YourTurnInput['polls']>[number] & { bandName: string; admin?: boolean }>;
    possible?: Array<YourTurnInput['events'][number] & { bandName: string }>;
  };
  /** Saved answers the admins were not told about yet (lib/answerNotice). */
  untold?: Array<{ eventId: string; title?: string; date?: string }>;
  /** The open to-dos given to this person in this band (useMyTodos), each with its event. */
  todos?: Array<{
    id: string; event_id: string; title: string; required?: boolean; due_date?: string | null;
    event?: { title: string; date: string | null; type: string | null; status: string | null; repeats?: boolean; rule?: unknown };
  }>;
  today: string; // YYYY-MM-DD
  now?: Date;
  userId?: string | null;
  isAdmin: boolean;
  /** Upcoming events (band + personal), with their line-up by event id. */
  events: Array<{
    id?: string | null;
    eventId?: string | null;
    occurrence_of?: string | null;
    title?: string | null;
    event_date?: string | null;
    /** Another band's rehearsal that repeats: when it began (lib/otherBands). */
    first_date?: string | null;
    date?: string | null;
    event_type?: string | null;
    eventType?: string | null;
    status?: string | null;
    band_id?: string | null;
    is_recurring?: boolean | null;
    recurrence_rule?: unknown;
    /** 250: the residency the night belongs to (a row or an app event). */
    series_id?: string | null;
    seriesId?: string | null;
    venue_name?: string | null;
    venueName?: string | null;
    venue_city?: string | null;
    venueCity?: string | null;
    venue_address?: string | null;
    venueAddress?: string | null;
    start_time?: string | null;
    end_time?: string | null;
  }>;
  /** Last night's, no longer in `events`: when each ended. */
  lastNight?: YourTurnInput['events'];
  lineups?: Record<string, { name: string; userId?: string; status?: string; cantNights?: readonly string[] }[]>;
  /** Gigs not confirmed yet, which `events` leaves out: only the person's own answer is taken from them. */
  possible?: YourTurnInput['events'];
  holds?: Array<{ eventId: string; date: string; /** Its hours and whose it is, always: without them it left the list while its night was on. */ startTime: string | null; endTime: string | null; bandId: string | null; myAnswer: string | null; bandName?: string; place?: string; goTo?: string; time?: string }>;
  payouts?: Array<{ eventId: string; title?: string | null; date?: string | null; total: number; payouts: unknown[]; locked?: boolean; currency?: string }>;
  /** Payouts sent and not confirmed (payoutsAwaiting): a member's own; for an admin, the musicians'. */
  awaiting?: Array<{ eventId: string; title?: string | null; date?: string | null; userId: string; fee: number; paidAt: string; overdue: boolean; currency?: string; flaggedAt?: string; name?: string }>;
  polls?: Array<{
    id: string;
    title?: string | null;
    status: string;
    created_by?: string | null;
    invited_user_ids?: string[] | null;
    vote_deadline?: string | null;
    vote_by?: string | null;
    total_members_count?: number | null;
    options?: Array<{ proposed_date?: string; has_voted?: boolean; votes?: Array<{ user_id?: string }> | null }> | null;
    /** The viewer answered "None of these work" (102). */
    declined_all?: boolean;
    /** Who answered "None of these work" (102). */
    unavailable?: Array<{ user_id?: string }> | null;
  }>;
  /** Polls being answered on their row right now: they stay, voted or not, until Done. */
  voting?: ReadonlySet<string>;
  /** Whether this person may vote in the poll (src/lib/pollPermissions canVoteInPoll). */
  canVote?: (poll: NonNullable<YourTurnInput['polls']>[number]) => boolean;
  /** The band's quotes, as the Quotes list has them. */
  quotes?: readonly (Parameters<typeof quoteTurn>[0] & { id: string })[];
  /** Where each stands with its client and its gig (useQuoteSignals); null: not read yet. */
  quoteSignals?: Record<string, QuoteSignals> | null;
  /** The clients who owe the band, the longest waiting first (moneyOverview). Read for admins only. */
  owing?: OwingClient[];
  /** Members' song suggestions still to review (admins). */
  suggestions?: number;
  /** Unread "How do you plug in?" notices, newest first. */
  plugAsks?: Array<{ id: string; bandId: string; words: string; bandName: string }>;
  practise?: Array<{ songId: string; title?: string | null; notes: unknown[]; lastDate: string; asked?: { by: string; words: string | null } }>;
  /** A quote accepted (246): the cards still due (shownReminders), formatted. */
  accepted?: Array<{ quoteId: string; eventId?: string | null; client?: string | null; title?: string | null; date?: string | null }>;
  confirmed?: Array<{ quoteId: string; date: string; place?: string; time?: string; bandName?: string; eventId?: string | null }>;
  /** What other bands ask me as a sub. */
  subs?: readonly SubAsk[];
  /** Events whose date this member has as confirmed (acked or not): no "Possible gig" row for them. */
  confirmedEventIds?: ReadonlySet<string>;
  /** The places a sub has said yes to (coveredKey). Undefined: not read yet, so nobody is said to be missing. */
  covered?: ReadonlySet<string>;
  /** The subs asked for a place and still to answer, by coveredKey. */
  asked?: ReadonlyMap<string, readonly AskedSub[]>;
  /** Line-ups count as waiting when the event is within this many days (admins). */
  lineupWindowDays?: number;
}

const day = (raw?: string | null) => (raw ? String(raw).slice(0, 10) : '');
const eventDay = (e: YourTurnInput['events'][number]) => day(e.event_date || e.date);
const timesOf = (e: YourTurnInput['events'][number]) => ({ date: eventDay(e), start: e.start_time, end: e.end_time, band: e.band_id });
/** Its day is gone, and it isn't still on (past midnight, or on its band's clock). */
const gone = (e: YourTurnInput['events'][number], today: string, now: Date) =>
  !!eventDay(e) && eventDay(e) < today && isGigOver(timesOf(e), now);
const typeOf = (e: YourTurnInput['events'][number]): TurnEvent['type'] => {
  const t = String(e.event_type || e.eventType || '').toLowerCase();
  if (t === 'rehearsal' || String(e.status || '').toLowerCase() === 'rehearsal') return 'rehearsal';
  if (!e.band_id) return 'personal';
  return isGigType(t) ? 'gig' : 'other';
};
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const seriesOf = (e: YourTurnInput['events'][number]): string | undefined => e.series_id || e.seriesId || undefined;
/** What an answer is given for: the start, the end and the place on the row. */
const whenWhere = (e: YourTurnInput['events'][number]): Pick<TurnEvent, 'start' | 'end' | 'place' | 'goTo'> => {
  const known = (v?: string | null) => (v && v.trim().toUpperCase() !== 'TBD' ? v.trim() : '');
  const venue = known(e.venue_name || e.venueName);
  const city = known(e.venue_city || e.venueCity);
  const goTo = typeOf(e) === 'gig' ? placeToReach({ venue, address: e.venue_address || e.venueAddress, city }) : '';
  return { start: e.start_time ?? null, end: e.end_time ?? null, place: venue || city, ...(goTo ? { goTo } : {}) };
};
const OVER = new Set(['declined', 'rejected', 'expired', 'archived', 'cancelled']);
/**
 * The gigs not confirmed yet that still wait for answers: one whose quote was declined, or has expired,
 * keeps its place in the calendar and asks nobody (the members' rule, `bw_date_hold_live`, 178).
 */
export function possibleGigs<E extends { id?: string | null; quote_id?: string | null }>(
  events: E[],
  quotes: Array<{ id?: string; status?: string | null; valid_until?: string | null; converted_to_event_id?: string | null }>,
  today: string,
): E[] {
  const over = quotes.filter((q) => OVER.has(String(q.status || '').toLowerCase()) || isQuoteExpired(q.status, q.valid_until, today));
  return events.filter((e) => !over.some((q) => (!!e.quote_id && q.id === e.quote_id) || (!!e.id && q.converted_to_event_id === e.id)));
}

/** Nobody touched it since: only if one of these days is known, never guessed. */
const leftAlone = (at: readonly (string | null | undefined)[], since: string) => {
  const days = at.map(day).filter(Boolean);
  return days.length > 0 && days.every((d) => d < since);
};

type Shows = Pick<YourTurnInput, 'quoteSignals' | 'events' | 'lastNight'>;

/** The show a client owes for, with its hours when somebody wrote them. */
function owingShow(c: OwingClient, input: Shows) {
  const s = c.quoteId ? input.quoteSignals?.[c.quoteId] : null;
  const e = [...input.events, ...(input.lastNight ?? [])].find((x) => (x.eventId || x.id) === c.eventId);
  return { date: c.gigDate, band: e?.band_id, ...(s?.gigEnd && s.gigDate === c.gigDate ? { start: s.gigStart, end: s.gigEnd } : { start: e?.start_time, end: e?.end_time }) };
}

/** To collect, but its show may still be on: its own hours, or noon of the next day when nobody wrote them. */
export function mayStillPlay(c: OwingClient, input: Shows & Pick<YourTurnInput, 'now'>): boolean {
  return c.state === 'collect' && !!input.now && !hasPlayed(owingShow(c, input), input.now);
}

/** When the list, read at `now`, changes by itself next: a show with money to ask or an answer to give is over (at the band's midnight too), a poll's vote closes, or the day is over. */
export function nextTurnChange(now: Date, input: Shows & Pick<YourTurnInput, 'owing' | 'quotes' | 'polls' | 'elsewhere' | 'possible' | 'holds'>): Date {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const today = toLocalDateString(now);
  return [...(input.owing ?? []).map((c) => owingShow(c, input)), ...(input.quotes ?? []).map((q) => quoteShow(q, input.quoteSignals?.[q.id]))]
    .map((show) => playedAt(show, now))
    .concat([...input.events, ...(input.possible ?? []), ...(input.elsewhere?.events ?? []), ...(input.elsewhere?.possible ?? [])].filter((e) => eventDay(e) <= today).map((e) => overAt(timesOf(e), now)))
    .concat((input.holds ?? []).map((h) => overAt({ date: h.date, start: h.startTime, end: h.endTime, band: h.bandId }, now)))
    // Closed from the moment after its deadline.
    .concat([...(input.polls ?? []), ...(input.elsewhere?.polls ?? [])].map((p) => (p.status === 'polling' && p.vote_deadline ? new Date(+new Date(p.vote_deadline) + 1) : null)))
    .reduce<Date>((first, at) => (at && at > now && at < first ? at : first), midnight);
}

/** The stage of what isn't soon. */
function stageOf(i: TurnItem, today: string): Exclude<HomeStage, 'soon'> {
  const past = (d: string | null | undefined) => !!d && d < today;
  switch (i.kind) {
    case 'plugIn':
    case 'suggestions':
    case 'practise':
      return 'whenever';
    case 'quote':
      return i.turn.step === 'remind' ? 'whenever' : past(i.sortKey) ? 'past' : 'open';
    // Money after a show. (Not the pay a person says hasn't come, or is asked about: they wait for an answer.)
    case 'payout':
    case 'unconfirmed':
    case 'owing':
      return 'past';
    case 'untold':
      return past(i.date) ? 'past' : 'open';
    case 'todo':
      return i.over ? 'past' : 'open';
    default:
      return 'open';
  }
}

/** The date an item is about, when it is that near: it goes first. (A payout, a balance or a song to practise is about what was played.) */
function soonDay(i: TurnItem, today: string): string | null {
  const last = addDays(today, SOON_DAYS);
  const near = (d: string | null | undefined) => (d && day(d) >= today && day(d) <= last ? day(d) : null);
  switch (i.kind) {
    case 'sub':
    case 'rsvp':
    case 'lineup':
    case 'out':
      return near(i.event.date);
    // Only today's: one for tomorrow doesn't go before a client waiting for an answer.
    case 'todo':
      return near(i.first.due) === today || near(i.event.date) === today ? today : null;
    case 'untold':
    case 'confirmed':
    case 'hold':
    case 'quote':
      return near(i.date);
    default:
      return null;
  }
}

export function yourTurn(input: YourTurnInput): TurnItem[] {
  const { today, userId, isAdmin } = input;
  const now = input.now ?? new Date(`${today}T12:00:00`);
  const items: TurnItem[] = [];

  // One entry per event: the dates of a repeating rehearsal share the series' line-up.
  const seen = new Set<string>();
  const upcoming: Array<{ id: string; e: YourTurnInput['events'][number] }> = [];
  for (const e of [...input.events].sort((a, b) => eventDay(a).localeCompare(eventDay(b)))) {
    const id = String(e.occurrence_of || e.eventId || e.id || '');
    if (!id || id.includes('-occ-') || seen.has(id)) continue;
    if (String(e.status || '').toLowerCase() === 'cancelled') continue;
    if (gone(e, today, now)) continue;
    seen.add(id);
    upcoming.push({ id, e });
  }

  // No answer yet before a change to confirm, the nearest first.
  for (const s of input.subs ?? []) {
    // Another band's, whose clock isn't known here: past midnight a show is on until its own end (Sub gigs has it a day longer).
    if (s.event.date && s.event.date < today && isGigOver({ date: s.event.date, start: s.event.start, end: s.event.end, band: null }, now)) continue;
    items.push({ kind: 'sub', id: `sub-${s.requestId}`, ...s, sortKey: `${s.changed ? 1 : 0}${s.event.date ?? '9999'}` });
  }

  for (const u of input.untold ?? []) {
    items.push({ kind: 'untold', id: `untold-${u.eventId}`, eventId: u.eventId, title: u.title || '', date: day(u.date) || null, sortKey: day(u.date) || '9999' });
  }

  // My RSVPs.
  // A residency (250) asks once: its first night still to answer stands for all.
  if (userId) {
    const askedSeries = new Set<string>();
    // The other bands' too, under their name: only this one's have a band's work on them (line-ups, a series to extend).
    const others = (input.elsewhere?.events ?? [])
      .map((e) => ({ id: String(e.eventId || e.id || ''), e, bandName: e.bandName }))
      .filter(({ id, e }) => !!id && !seen.has(id) && !!seen.add(id) && !['cancelled', 'canceled'].includes(String(e.status || '').toLowerCase()) && !gone(e, today, now));
    for (const { id, e, bandName } of [...upcoming.map((u) => ({ ...u, bandName: '' })), ...others]) {
      const me = input.lineups?.[id]?.find((m) => m.userId === userId);
      if (me?.status !== 'pending') continue;
      const sid = seriesOf(e);
      if (sid) {
        if (askedSeries.has(sid)) continue;
        askedSeries.add(sid);
      }
      // A no to its next night, and the others still to answer (355): asked on the first they can make.
      const on = cantOn(me, eventDay(e)) ? nextICan({ date: e.first_date ?? eventDay(e), is_recurring: true, recurrence_rule: e.recurrence_rule }, me, eventDay(e)) : eventDay(e);
      if (on === undefined) continue;
      items.push({
        kind: 'rsvp',
        id: `rsvp-${id}`,
        event: { id, title: e.title || '', date: on || null, type: typeOf(e), ...whenWhere(e), ...(e.is_recurring && e.recurrence_rule ? { repeats: true } : {}), ...(sid ? { seriesId: sid } : {}), ...(e.band_id ? { bandId: e.band_id } : {}) },
        ...(bandName ? { bandName } : {}),
        sortKey: on || '9999',
      });
    }
  }

  // Asked if I'm free for a gig not confirmed yet: Notifications has it under "Needs your answer", so it is here too.
  // A residency asks once here too.
  const askedNights = new Set<string>();
  // Another band's comes under its name (an admin there: a member has a date hold).
  for (const e of [...(input.possible ?? []).map((x) => ({ ...x, bandName: '' })), ...(input.elsewhere?.possible ?? [])].sort((a, b) => eventDay(a).localeCompare(eventDay(b)))) {
    const id = String(e.eventId || e.id || '');
    const d = eventDay(e);
    if (!userId || !id || seen.has(id) || gone(e, today, now) || ['cancelled', 'canceled'].includes(String(e.status || '').toLowerCase())) continue;
    if (input.lineups?.[id]?.find((m) => m.userId === userId)?.status !== 'pending' || input.holds?.some((h) => h.eventId === id)) continue;
    seen.add(id);
    const sid = seriesOf(e);
    if (sid && askedNights.has(sid)) continue;
    if (sid) askedNights.add(sid);
    items.push({ kind: 'rsvp', id: `rsvp-${id}`, event: { id, title: e.title || '', date: d || null, type: typeOf(e), ...whenWhere(e), ...(sid ? { seriesId: sid } : {}), ...(e.band_id ? { bandId: e.band_id } : {}) }, possible: true, ...(e.bandName ? { bandName: e.bandName } : {}), sortKey: d || '9999' });
  }

  // To-dos given to me: one row per event, its Required ones first (as on its page).
  const todosOf = new Map<string, NonNullable<YourTurnInput['todos']>>();
  for (const x of input.todos ?? []) todosOf.set(x.event_id, [...(todosOf.get(x.event_id) ?? []), x]);
  for (const [id, all] of todosOf) {
    const e = upcoming.find((u) => u.id === id)?.e;
    // A personal gig's page has no to-dos; one a member said no to doesn't open.
    if (e && typeOf(e) === 'personal') continue;
    if (!isAdmin && input.lineups?.[id]?.some((m) => m.userId === userId && m.status === 'declined')) continue;
    const of = all[0].event;
    // Not in this list: not confirmed yet, I'm not in its lineup, or over. Then only what was for
    // after it ("Send the invoice") stays, until it is done.
    if (!e && (!of || ['cancelled', 'canceled'].includes(String(of.status || '').toLowerCase()))) continue;
    const date = e ? eventDay(e) || null : occurrenceOn({ date: of!.date, is_recurring: of!.repeats, recurrence_rule: of!.rule }, null, today)?.date ?? of!.date;
    const ahead = !!e || !date || date >= today;
    const list = ahead ? all : all.filter((x) => {
      const due = day(x.due_date);
      return !!due && (due >= today || (!of!.repeats && due > of!.date!));
    });
    if (!list.length) continue;
    const first = list.find((x) => x.required) ?? list[0];
    items.push({
      kind: 'todo',
      id: `todo-${id}`,
      event: { id, title: (e ? e.title : of!.title) || '', date, type: e ? typeOf(e) : of!.type === 'rehearsal' ? 'rehearsal' : 'gig' },
      count: list.length,
      ids: list.map((x) => x.id),
      first: { id: first.id, title: first.title, due: day(first.due_date) || null },
      late: list.map((x) => day(x.due_date)).filter((d): d is string => !!d && d < today).sort()[0] ?? null,
      over: !ahead && !list.some((x) => day(x.due_date) >= today),
      // What is due first, first: a late one is on top.
      sortKey: list.map((x) => day(x.due_date) || date || '9999').sort()[0],
    });
  }

  // A quote accepted (246): the members take note.
  for (const c of input.confirmed ?? []) {
    items.push({ kind: 'confirmed', id: `confirmed-${c.quoteId}`, quoteId: c.quoteId, date: day(c.date), place: c.place ?? '', time: c.time ?? '', bandName: c.bandName ?? '', sortKey: day(c.date) || '9999' });
  }

  // Possible gigs to keep free, not answered yet (not once the date is confirmed).
  for (const h of input.holds ?? []) {
    if (h.myAnswer || input.confirmedEventIds?.has(h.eventId) || (h.date && isGigOver({ date: h.date, start: h.startTime, end: h.endTime, band: h.bandId }, now))) continue;
    items.push({
      kind: 'hold',
      id: `hold-${h.eventId}`,
      eventId: h.eventId,
      date: h.date,
      place: h.place ?? '',
      ...(h.goTo ? { goTo: h.goTo } : {}),
      time: h.time ?? '',
      bandName: h.bandName ?? '',
      sortKey: day(h.date) || '9999',
    });
  }

  // Not the ones whose gig or due date is still ahead: nothing to do for them yet.
  // Nor the one the band may still be playing, after midnight.
  const unpaid = isAdmin ? (input.owing ?? []).filter((c) => c.state !== 'notYet' && !mayStillPlay(c, input)) : [];
  const unpaidGigs = new Set(unpaid.map((c) => c.eventId));

  // Payouts after a show (admin: the musicians; member: their own fee).
  for (const p of input.payouts ?? []) {
    // The client's money comes first, and has its own row: "hasn't paid" is not said twice.
    if (isAdmin && p.locked && unpaidGigs.has(p.eventId)) continue;
    items.push({
      kind: 'payout',
      id: `payout-${p.eventId}`,
      eventId: p.eventId,
      title: p.title || '',
      date: day(p.date) || null,
      total: p.total,
      people: p.payouts.length,
      locked: !!p.locked,
      sortKey: day(p.date) || '0000',
      ...(p.currency ? { currency: p.currency } : {}),
    });
  }

  // M1: money sent and not confirmed. The member confirms (it is their turn
  // at once, a reminder after 3 days); the admin is told after 3 days.
  if (isAdmin) {
    const late = new Map<string, Extract<TurnItem, { kind: 'unconfirmed' }>>();
    for (const a of input.awaiting ?? []) {
      if (a.userId === userId) continue;
      if (a.flaggedAt) {
        items.push({ kind: 'notArrived', id: `not-arrived-${a.eventId}-${a.userId}`, eventId: a.eventId, userId: a.userId, name: a.name || '', title: a.title || '', date: day(a.date) || null, amount: a.fee, since: a.flaggedAt, sortKey: a.flaggedAt, ...(a.currency ? { currency: a.currency } : {}) });
        continue;
      }
      if (!a.overdue) continue;
      let item = late.get(a.eventId);
      if (!item) {
        item = { kind: 'unconfirmed', id: `unconfirmed-${a.eventId}`, eventId: a.eventId, title: a.title || '', date: day(a.date) || null, total: 0, userIds: [], sortKey: a.paidAt, ...(a.currency ? { currency: a.currency } : {}) };
        late.set(a.eventId, item);
      }
      item.total = Math.round((item.total + a.fee) * 100) / 100;
      item.userIds.push(a.userId);
    }
    items.push(...late.values());
  } else {
    for (const a of input.awaiting ?? []) {
      if (a.userId !== userId) continue;
      items.push({ kind: 'received', id: `received-${a.eventId}`, eventId: a.eventId, title: a.title || '', date: day(a.date) || null, amount: a.fee, reminder: a.overdue, sortKey: a.paidAt, ...(a.currency ? { currency: a.currency } : {}) });
    }
  }

  // Rehearsal polls: vote where invited and not voted yet; then, for admins, lock in a date once
  // votes are in (the Duo's Band desk shows this list: UX audit 12-15 A-2). Proposals wait on admins.
  // Another band's: the vote, and a proposal where I'm an admin.
  const allPolls = [...(input.polls ?? []).map((p) => ({ ...p, bandName: '', admin: isAdmin })), ...(input.elsewhere?.polls ?? [])];
  for (const p of allPolls) {
    if (p.status === 'polling') {
      // Every date has passed: nothing left to vote or lock in.
      if (isPollOver(p, input.today)) continue;
      const voters = new Set<string>();
      for (const o of p.options ?? []) for (const v of o.votes ?? []) if (v.user_id) voters.add(v.user_id);
      // "None of these work" is an answer too (102; Codex audit 12-17 #10).
      const answered = new Set(voters);
      for (const u of p.unavailable ?? []) if (u.user_id) answered.add(u.user_id);
      const invited = p.invited_user_ids?.length || p.total_members_count || 0;
      const voted = !input.voting?.has(p.id) && ((p.options ?? []).some((o) => o.has_voted) || !!p.declined_all);
      // Its vote-by has passed: a vote would be refused, so nobody is asked for one.
      const closed = isVoteClosedByServer(p, input.now);
      if (closed || voted || (input.canVote && !input.canVote(p))) {
        // Lock in needs a vote for a date still to come. Closed with none, it waits on the admins alone: a date all the same, or delete it.
        if (isAdmin && !p.bandName && (closed || pollDatesLeft(p.options, input.today).some((o) => o.votes?.some((v) => v.user_id)))) {
          const closes = day(p.vote_deadline || p.vote_by);
          items.push({ kind: 'lock', id: `lock-${p.id}`, pollId: p.id, title: p.title || '', voted: answered.size, invited, ...(closed ? { closed } : {}), sortKey: closes || '9999' });
        }
        continue;
      }
      items.push({
        kind: 'vote',
        id: `vote-${p.id}`,
        pollId: p.id,
        title: p.title || '',
        voted: answered.size,
        invited,
        closesAt: p.vote_deadline || p.vote_by || null,
        ...(p.bandName ? { bandName: p.bandName } : {}),
        sortKey: day(p.vote_deadline || p.vote_by) || '9999',
      });
    } else if (p.status === 'proposed' && p.admin && p.created_by !== userId) {
      items.push({ kind: 'proposal', id: `proposal-${p.id}`, pollId: p.id, title: p.title || '', ...(p.bandName ? { bandName: p.bandName } : {}), sortKey: '9999' });
    }
  }

  // Admins: a series ending in the next two weeks, to extend (owner request Dec 15).
  // The dates of a series carry its rule; the earliest one given starts the count.
  if (isAdmin) {
    const firstOf = new Map<string, YourTurnInput['events'][number]>();
    for (const e of input.events) {
      if (!e.is_recurring || !e.recurrence_rule) continue;
      const id = String(e.occurrence_of || e.eventId || e.id || '').replace(/-occ-.*$/, '');
      const prev = firstOf.get(id);
      if (id && (!prev || eventDay(e) < eventDay(prev))) firstOf.set(id, e);
    }
    for (const [id, e] of firstOf) {
      const last = eventDay(e) ? seriesEndingSoon(eventDay(e), e.recurrence_rule as Parameters<typeof seriesEndingSoon>[1], today) : null;
      if (last) items.push({ kind: 'seriesEnds', id: `series-ends-${id}`, eventId: id, title: e.title || '', lastDate: last, sortKey: last });
    }
  }

  // Admins: a gig someone can't make has an empty place until a sub says yes, or they come off its lineup.
  if (isAdmin && input.covered) {
    const inSeries = new Set<string>();
    for (const { id, e } of upcoming) {
      const type = typeOf(e);
      if (type === 'personal' || type === 'rehearsal') continue;
      const people = (input.lineups?.[id] ?? []).flatMap((m) =>
        m.userId && String(m.status || '').toLowerCase() === 'declined' && !input.covered!.has(coveredKey(id, m.userId)) ? [{ userId: m.userId, name: m.name, me: m.userId === userId, ...((m as { left?: boolean }).left ? { left: true } : {}) }] : [],
      );
      if (!people.length) continue;
      const sid = seriesOf(e);
      if (sid && inSeries.has(sid)) continue;
      if (sid) inSeries.add(sid);
      const d = eventDay(e);
      const waiting = people.map((p) => input.asked?.get(coveredKey(id, p.userId)) ?? []);
      items.push({ kind: 'out', id: `out-${id}`, event: { id, title: e.title || '', date: d || null, type, ...(sid ? { seriesId: sid } : {}), ...whenWhere(e) }, people, asked: waiting.flat(), unasked: waiting.filter((w) => w.length === 0).length, sortKey: d || '9999' });
    }
  }

  // Admins: band events coming up soon whose line-up hasn't answered.
  if (isAdmin) {
    const until = addDays(today, input.lineupWindowDays ?? 14);
    const waitingSeries = new Set<string>();
    for (const { id, e } of upcoming) {
      const d = eventDay(e);
      if (!d || d > until || typeOf(e) === 'personal') continue;
      // Made with no signal and still on this device: nobody has been asked yet.
      if (id.startsWith('offline_')) continue;
      const pending = (input.lineups?.[id] ?? []).filter((m) => m.status === 'pending' && m.userId !== userId).map((m) => m.name);
      if (!pending.length) continue;
      const sid = seriesOf(e);
      if (sid) {
        if (waitingSeries.has(sid)) continue;
        waitingSeries.add(sid);
      }
      items.push({
        kind: 'lineup',
        id: `lineup-${id}`,
        event: { id, title: e.title || '', date: d, type: typeOf(e), ...(sid ? { seriesId: sid } : {}), ...whenWhere(e) },
        pending,
        sortKey: d,
      });
    }

    // 250: a residency whose last night is 14 days away or less: extend?
    const lastBySeries = new Map<string, { last: string; title: string }>();
    for (const { e } of upcoming) {
      const sid = seriesOf(e);
      const d = eventDay(e);
      if (!sid || !d) continue;
      const cur = lastBySeries.get(sid);
      if (!cur || d > cur.last) lastBySeries.set(sid, { last: d, title: e.venue_name || e.venueName || e.title || '' });
    }
    for (const [sid, { last, title }] of lastBySeries) {
      const days = Math.round((new Date(`${last}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86_400_000);
      if (days < 0 || days > 14) continue;
      items.push({ kind: 'residency_end', id: `residency-end-${sid}`, seriesId: sid, title, last, days, sortKey: last });
    }
  }

  // Admins: the quotes, by the Quotes list's own rule. What is the band's turn there is a row here, and so is a client to remind.
  const onQuoteRow = new Set<OwingClient>();
  let unsettled = 0;
  if (isAdmin) {
    const oldest = addDays(today, -QUOTE_ROW_DAYS);
    // An acceptance the server already told us of (246), before the list or its signals say it too.
    const told = (input.accepted ?? []).filter((a) => {
      const q = input.quotes?.find((x) => x.id === a.quoteId);
      return !q || String(q.status).toUpperCase() !== 'ACCEPTED' || !input.quoteSignals?.[a.quoteId];
    });
    for (const a of told) {
      if (day(a.date) && day(a.date) < oldest) continue;
      items.push({
        kind: 'quote', id: `quote-${a.quoteId}`, quoteId: a.quoteId, turn: { group: 'turn', state: a.eventId ? 'gig_waiting' : 'no_gig', step: 'gig' },
        title: a.title || '', client: a.client || '', date: day(a.date) || null, sentAt: null, owed: null, sortKey: day(a.date) || '9999',
      });
    }
    const rows = (input.quotes ?? []).flatMap((q) => {
      if (told.some((a) => a.quoteId === q.id)) return [];
      const signals = input.quoteSignals?.[q.id] ?? null;
      const turn = quoteTurn(q, signals, today, input.now);
      if (turn.group !== 'turn' && turn.step !== 'remind') return [];
      const on = day(signals?.gigDate) || day(q.eventDate);
      const nobodys = LEFT_ALONE.has(turn.state) || (turn.step === 'remind' && !day(q.validUntil));
      // What isn't settled is a question to the band: it waits however old the gig is.
      const old = on ? on < oldest && turn.state !== 'not_settled' : nobodys && leftAlone([q.updatedAt, q.sentAt, signals?.toldAt], oldest);
      return old ? [] : [{ q, turn, on }];
    });
    // What isn't settled first: what is due on it isn't known, so the clients' row can't count it. Then the newest.
    const open = (r: (typeof rows)[number]) => r.turn.state === 'not_settled';
    const balances = rows.filter((r) => r.turn.step === 'balance').sort((a, b) => Number(open(b)) - Number(open(a)) || b.on.localeCompare(a.on));
    // Never asked, or the rest of a price raised after it was paid: the same money as the client's own row.
    const owedOn = ({ q, turn }: (typeof rows)[number]) => {
      const theirs = turn.step === 'balance' ? unpaid.filter((c) => c.quoteId === q.id) : [];
      return theirs.find((c) => c.eventId === q.convertedToEventId) ?? theirs[0] ?? null;
    };
    const own = new Set(balances.slice(0, BALANCE_ROWS));
    own.forEach((r) => {
      const owed = owedOn(r);
      if (owed) onQuoteRow.add(owed);
    });
    // The clients' row says how many more there are to settle; with nobody in it, they keep their own.
    const more = balances.slice(BALANCE_ROWS).filter(open);
    if (unpaid.some((c) => !onQuoteRow.has(c))) unsettled = more.length;
    else more.forEach((r) => own.add(r));
    for (const r of rows) {
      const { q, turn, on } = r;
      if (turn.step === 'balance' && !own.has(r)) continue;
      const owed = owedOn(r);
      items.push({
        kind: 'quote', id: `quote-${q.id}`, quoteId: q.id, turn, title: q.eventName || '', client: q.clientName || '', date: day(q.eventDate) || null, sentAt: q.sentAt ?? null,
        owed, sortKey: on || '9999',
      });
    }
  }

  // A balance with its quote's row above is not said twice, and one without it is never left out.
  const [longest, ...others] = unpaid.filter((c) => !onQuoteRow.has(c));
  if (longest) items.push({ kind: 'owing', id: 'owing-client', client: longest, others, unsettled, sortKey: [longest, ...others].map((c) => c.gigDate).sort().pop()! });

  if (isAdmin && input.suggestions) items.push({ kind: 'suggestions', id: 'suggestions', count: input.suggestions, sortKey: '9999' });

  // Asked more than once, one row for the band: the newest.
  const askedBands = new Set<string>();
  for (const a of input.plugAsks ?? []) {
    if (askedBands.has(a.bandId)) continue;
    askedBands.add(a.bandId);
    items.push({ kind: 'plugIn', id: `plug-in-${a.bandId}`, noticeId: a.id, bandName: a.bandName, words: a.words, sortKey: '9999' });
  }

  // Songs with open rehearsal notes for me.
  for (const g of input.practise ?? []) {
    items.push({
      kind: 'practise',
      id: `practise-${g.songId}`,
      songId: g.songId,
      title: g.title || '',
      notes: g.notes.length,
      lastDate: g.lastDate,
      ...(g.asked ? { asked: g.asked } : {}),
      sortKey: `~${g.lastDate}`,
    });
  }

  const rank = (i: TurnItem) => TURN_ORDER.indexOf(slotOf(i));
  const newest = (i: TurnItem) => i.sortKey.slice(0, 10);
  const soon = new Map(items.map((i) => [i, soonDay(i, today)]));
  const stage = (i: TurnItem): HomeStage => (soon.get(i) ? 'soon' : stageOf(i, today));
  items.sort((a, b) => {
    const [x, y] = [stage(a), stage(b)];
    if (x !== y) return HOME_STAGES.indexOf(x) - HOME_STAGES.indexOf(y);
    if (x === 'soon') return soon.get(a)!.localeCompare(soon.get(b)!) || rank(a) - rank(b) || a.sortKey.localeCompare(b.sortKey);
    return (x === 'past' ? newest(b).localeCompare(newest(a)) : 0) || rank(a) - rank(b) || a.sortKey.localeCompare(b.sortKey);
  });
  // The clients' row, which holds the older money, is never lost below it: after the balances; first of what is past with none, or when somebody is late.
  const at = items.findIndex((i) => i.kind === 'owing');
  if (at < 0) return items;
  const [owing] = items.splice(at, 1);
  const lastBalance = items.reduce((n, i, k) => (i.kind === 'quote' && i.turn.step === 'balance' && stage(i) === 'past' ? k : n), -1);
  const firstPast = items.findIndex((i) => stage(i) === 'past' || stage(i) === 'whenever');
  const late = [longest, ...others].some((c) => c.late);
  items.splice(lastBalance >= 0 && !late ? lastBalance + 1 : firstPast < 0 ? items.length : firstPast, 0, owing);
  return items;
}

/** How many rows the phone shows before "n more" (the iPad shows them all). */
export const TURN_PHONE_LIMIT = 5;
