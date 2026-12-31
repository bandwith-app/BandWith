/**
 * What an inbox row is now (2.0): a question answered on it, one already
 * answered, one that is over, or news. Read from the event, the possible date
 * or the poll as this phone has them, never from the notice's own copy: a
 * question that is over never shows a button that does nothing.
 */
import { answeredAlready, type AnswerSeen } from '@/lib/inboxAnswerSeen';
import { canAsk, needsYourAnswer } from '@/lib/inboxClear';
import { isResidencyInvite } from '@/lib/inviteWhen';
import { isPollOver } from '@/lib/pollDates';
import { isPollVotingClosed, type RehearsalPoll } from '@/lib/services/rehearsalPolls';
import { pollStillAsks } from '@/lib/pollAsks';
import { isHoldOver, type DateHold } from '@/lib/dateHolds';
import { isGigOver } from '@/lib/gigTiming';

/** An invitation to a date still possible: as the date is now, when this device knows it; else as it was sent. */
export const invitePossible = (tentative: unknown, status?: string | null): boolean => (status ? /^QUOTED?$/i.test(status) : !!tentative);

export interface AskNotice {
  id: string;
  type: string;
  read: boolean;
  read_at?: string | null;
  created_at: string;
  band_id?: string | null;
  data?: Record<string, unknown> | null;
}

export type OverWhy = 'cancelled' | 'past' | 'free' | 'closed' | 'gone';

export type RowState =
  /** "Can you play?": both answers on the row. */
  | { kind: 'ask'; ask: 'booked' | 'possible'; via: 'invite' | 'hold'; eventId: string }
  /** Asks, and its page is needed to answer: a residency's nights, an event not on this phone, a proposal. */
  | { kind: 'open' }
  /** A rehearsal poll; `poll` undefined while it is read. */
  | { kind: 'poll'; pollId: string; poll?: RehearsalPoll }
  | { kind: 'answered'; answer: 'yes' | 'no'; possible: boolean; eventId?: string }
  | { kind: 'voted' }
  | { kind: 'over'; why: OverWhy }
  | { kind: 'news' };

export interface AskFacts {
  userId?: string | null;
  /** The event as this phone has it. */
  event?: { date?: string; time?: string | null; timeSet?: boolean; endTime?: string | null; band_id?: string | null; status?: string; cancelled?: boolean; is_recurring?: boolean } | null;
  /** The viewer's answer on the event, when known. */
  mine?: AnswerSeen | null;
  /** The possible date: null when it is over, undefined while not read. */
  hold?: DateHold | null;
  /** The poll: null when it is gone, undefined while not read. */
  poll?: RehearsalPoll | null;
  /** Its dates are being tapped on the row. */
  voting?: boolean;
  /** YYYY-MM-DD. */
  today: string;
  /** The moment, for a show still on after midnight; absent: noon of `today`. */
  now?: Date;
}

export const isDateReask = (n: Pick<AskNotice, 'type' | 'data'>): boolean =>
  n.type === 'event_update' && n.data?.kind === 'date_changed_declined' && !!n.data?.event_id;

export const isHoldNotice = (n: Pick<AskNotice, 'type'>): boolean => n.type === 'date_hold' || n.type === 'date_hold_changed';

export const pollIdOf = (n: Pick<AskNotice, 'type' | 'data'>): string | null =>
  n.type === 'rehearsal_poll' || n.type === 'rehearsal_proposal' ? String(n.data?.poll_id ?? n.data?.pollId ?? '') || null : null;

export const eventIdOf = (n: Pick<AskNotice, 'data'>): string | null => (n.data?.event_id ? String(n.data.event_id) : null);

/** Its day is before today and it is not still on (past midnight, or on its band's clock). */
const passed = (date: unknown, f: AskFacts, of: { start?: unknown; end?: unknown; band?: unknown } = {}): boolean =>
  typeof date === 'string' && date.length >= 10 && date.slice(0, 10) < f.today
  && isGigOver({ date: date.slice(0, 10), start: str(of.start), end: str(of.end), band: str(of.band) }, f.now ?? new Date(`${f.today}T12:00:00`));
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

export function rowState(n: AskNotice, f: AskFacts): RowState {
  // The one list of what can ask: the server is asked for these rows by it too.
  // H10: a band they are no longer in asks nothing (353).
  if (!canAsk(n) || n.data?.band_left) return { kind: 'news' };
  const pollId = pollIdOf(n);
  if (pollId) {
    if (f.voting && f.poll && !isPollOver(f.poll)) return { kind: 'poll', pollId, poll: f.poll };
    if (n.read) return f.poll?.options?.some((o) => o.has_voted) || f.poll?.declined_all ? { kind: 'voted' } : { kind: 'news' };
    if (f.poll === null) return { kind: 'over', why: 'gone' };
    if (n.type === 'rehearsal_proposal') return f.poll && !pollStillAsks(n.type, f.poll, f.userId) ? { kind: 'news' } : { kind: 'open' };
    if (!f.poll) return { kind: 'poll', pollId };
    if (pollStillAsks(n.type, f.poll, f.userId)) return { kind: 'poll', pollId, poll: f.poll };
    if (f.poll.options?.some((o) => o.has_voted) || f.poll.declined_all) return { kind: 'voted' };
    return { kind: 'over', why: isPollOver(f.poll) || isPollVotingClosed(f.poll) || f.poll.status !== 'polling' ? 'closed' : 'gone' };
  }

  const eventId = eventIdOf(n);
  if (isHoldNotice(n)) {
    if (!eventId) return { kind: 'news' };
    // Over for the server hours after it is for the band: no question about it meanwhile.
    if (f.hold && f.hold.date < f.today && isHoldOver(f.hold, f.now ?? new Date(`${f.today}T12:00:00`))) return { kind: 'over', why: 'past' };
    if (f.hold?.myAnswer) return { kind: 'answered', answer: f.hold.myAnswer === 'free' ? 'yes' : 'no', possible: true, eventId };
    if (f.hold) return { kind: 'ask', ask: 'possible', via: 'hold', eventId };
    if (passed(n.data?.event_date, f, { start: n.data?.event_time, band: n.band_id })) return { kind: 'over', why: 'past' };
    // The date was taken, not freed: the gig is on, and its own invitation asks.
    if (f.event && !f.event.cancelled && f.event.status && f.event.status !== 'QUOTE') return { kind: 'over', why: 'gone' };
    if (f.hold === null) return { kind: 'over', why: 'free' };
    return { kind: 'news' };
  }

  const reask = isDateReask(n);
  if (n.type === 'event_invite' || reask) {
    const possible = invitePossible(n.data?.tentative, f.event?.status);
    if (f.event?.cancelled) return { kind: 'over', why: 'cancelled' };
    const ev = f.event;
    const date = ev?.date ?? n.data?.event_date;
    const of = ev?.date ? { start: ev.timeSet === false ? undefined : ev.time, end: ev.endTime, band: ev.band_id ?? n.band_id } : { start: n.data?.event_time, band: n.band_id };
    if (!f.event?.is_recurring && !isResidencyInvite(n.data) && passed(date, f, of)) return { kind: 'over', why: 'past' };
    const said = answeredAlready(n.created_at, f.mine);
    // A new date after a no: that no was for the old one.
    if (said) return { kind: 'answered', answer: said, possible, ...(eventId ? { eventId } : {}) };
    if (n.read) return { kind: 'news' };
    if (!eventId || isResidencyInvite(n.data) || !f.event?.date) return { kind: 'open' };
    return { kind: 'ask', ask: possible ? 'possible' : 'booked', via: 'invite', eventId };
  }
  return needsYourAnswer({ id: n.id, type: n.type, read: n.read, read_at: n.read_at, data: n.data }) ? { kind: 'open' } : { kind: 'news' };
}

/** Does the row wait for this person? */
export const asks = (s: RowState): boolean => s.kind === 'ask' || s.kind === 'open' || s.kind === 'poll';

/**
 * One question, one row: the invitation and the "possible date" of one event
 * (or two notices of one poll) ask the same thing. The newest stays, one that
 * still asks before one that is answered, and carries the ids of the ones it
 * stands for.
 */
export function foldQuestions<T extends AskNotice>(rows: readonly T[], stateOf: (n: T) => RowState): { row: T; state: RowState; ids: string[] }[] {
  const out: { row: T; state: RowState; ids: string[] }[] = [];
  const at = new Map<string, number>();
  for (const row of rows) {
    const state = stateOf(row);
    const key =
      (state.kind === 'ask' || state.kind === 'answered') && state.eventId ? `event:${state.eventId}` : state.kind === 'poll' ? `poll:${state.pollId}` : null;
    const i = key ? at.get(key) : undefined;
    if (i !== undefined) {
      const ids = [...out[i].ids, row.id];
      out[i] = asks(state) && !asks(out[i].state) ? { row, state, ids } : { ...out[i], ids };
      continue;
    }
    if (key) at.set(key, out.length);
    out.push({ row, state, ids: [row.id] });
  }
  return out;
}
