/**
 * What is done with no signal and sent later, besides gigs, songs and answers: votes on rehearsal
 * dates, a gig's new expense, a gig cancelled or deleted, its stage, my version of a song to a band. Each can be sent twice and
 * counts once. What someone else changed meanwhile is never written over: it goes to "Not saved"
 * with why, to decide (keptActions.ts sends or keeps; syncQueue.ts sends what was kept).
 */
import { supabase } from '@/lib/supabase';
import { deviceAccount } from '@/lib/deviceAccount';
import { t } from '@/lib/i18n';
import { sameUnit, type EventRow } from '@/lib/eventRowChange';
import { money } from '@/lib/currency';
import { mapEventStatus } from '@/lib/eventStatus';
import { FOR_BAND_COLUMNS } from '@/lib/forBand';
import { eventStartTime } from '@/lib/inviteWhen';
import { deleteBandEvent, EventNotDeleted } from '@/lib/services/eventDelete';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { deletePersonalGig } from '@/lib/services/events';
import { changeGigStatus } from '@/lib/services/gigStatus';
import { clearPollUnavailable, markPollUnavailable, setPollVote, tellLockedInNow, tellPollNow, type KeptLockedIn, type KeptPoll } from '@/lib/services/rehearsalPolls';
import { addGigExpense, correctSentExpense, type Transaction } from '@/lib/services/transactions';
import { saveEventStageChecked } from '@/lib/services/eventStage';
import { asKept, mineFields, sameSection, STAGE_FIELDS } from '@/lib/stageMerge';
import type { StageData } from '@/lib/stagePlot';
import { clearedDates, type VoteOverlay } from '@/lib/pollVoteSync';
import type { GigSince, RefusedAction } from '@/lib/liveOutbox';
import { EXPENSE_LABELS } from '@/lib/gigExpenses';
import { shortDay } from '@/lib/pollDay';
import { shareKeptVersion, type KeptVersion } from '@/lib/mySongs/shareVersion';
import { beforeCutoff } from './cutoff';
import { insideSince, type GigInside } from './gigInside';
import type { KeptLineupNotice } from './lineupNotice';
import { saveQueuedLineup, sendQueuedInvite } from './queuedInvite';
import { sendQueuedRemoval } from './queuedRemoval';
import { invitesSent } from '@/lib/eventInvites';
import { realGigId } from './realGigIds';
import { replaySubAnswer, replaySubDates, type KeptSubAnswer, type KeptSubDates } from './subAnswers';

export const KEPT_ACTIONS = ['poll_vote', 'add_expense', 'cancel_gig', 'save_stage', 'tell_locked_in', 'tell_lineup', 'tell_poll', 'share_version', 'sub_answer', 'sub_dates'] as const;
export type KeptActionType = (typeof KEPT_ACTIONS)[number];
/** What someone is to be told of a save already made (lockedInNotice.ts, lineupNotice.ts, pollNotice.ts): nothing to keep in "Not saved". */
export type KeptNoticeType = 'tell_locked_in' | 'tell_lineup' | 'tell_poll';
export const isKeptNotice = (type: string): type is KeptNoticeType => type === 'tell_locked_in' || type === 'tell_lineup' || type === 'tell_poll';
export const isKeptAction = (type: string): type is KeptActionType => (KEPT_ACTIONS as readonly string[]).includes(type);

export interface KeptPollVote { pollId: string; userId: string; title?: string; overlay: VoteOverlay }
export interface KeptExpense {
  eventId: string;
  /** What is inserted, with its id made here. */
  row: Record<string, unknown> & { id: string };
  /** "Parking: $40", for the lists of what waits and of what was not saved. */
  words: string;
  /** Corrected while it waited: an earlier version may be on the server already. */
  edited?: true;
  /** The versions kept before this one: one may be on the server already. */
  mine?: Record<string, unknown>[];
  /** "Use mine", after someone else had corrected it too: theirs, as it was when I chose. */
  seen?: Record<string, unknown>;
}
/** The gig as it was when it was cancelled or deleted here. `opened` gone: decided again, whatever changed. */
export interface KeptGigOff {
  eventId: string;
  title?: string;
  opened?: EventRow;
  /** Its band, when `opened` is gone. */
  bandId?: string;
  /** For the subs our email doesn't reach (TellAfterDelete's context). */
  subs?: unknown;
  /** Sent once already, with no answer: it may be done. */
  sent?: true;
}
export interface KeptDelete extends KeptGigOff {
  /** A personal gig's owner. */
  personalOf?: string;
  /** Checked against the gig as it is when it is sent (an older app's delete is not). */
  asSeen: true;
  status?: string | null;
  setlistId?: string | null;
  /** Who was on its lineup, when it was known. */
  lineup?: string[];
  /** When it was deleted here: what somebody else added to it after that is asked about. */
  at?: string;
  /** Its to-dos and songs as they were here then. */
  inside?: GigInside;
}
export interface KeptStage {
  eventId: string;
  bandId: string;
  title?: string;
  next: StageData;
  /** The stored revision it was made on (null: nothing was stored). */
  expected: number | null;
  from: StageData | null;
  /** Versions kept before this one: one may be on the server already, its answer lost. */
  mine?: StageData[];
}

/** The same thing done again before it was sent: only the last one goes. */
export const actionKey = (type: string, payload: unknown): string | null => {
  const p = (payload ?? {}) as { pollId?: string; eventId?: string; requestId?: string; row?: { id?: string }; songId?: string; bandId?: string };
  if (type === 'poll_vote' || type === 'tell_locked_in' || type === 'tell_poll') return `${type}:${p.pollId}`;
  if (type === 'tell_lineup') return p.requestId ?? null;
  if (type === 'sub_answer' || type === 'sub_dates') return `${type}:${p.requestId}`;
  if (type === 'add_expense') return `${type}:${p.row?.id}`;
  if (type === 'share_version') return `${type}:${p.songId}:${p.bandId}`;
  if (type === 'cancel_gig' || type === 'save_stage' || type === 'delete_event') return `${type}:${p.eventId && realGigId(p.eventId)}`;
  return null;
};

/** Sends still on their way, by action: one whose answer is late may land any moment. */
const onTheirWay = new Map<string, Set<Promise<unknown>>>();
export function trackSend<T>(key: string | null, send: Promise<T>): Promise<T> {
  if (!key) return send;
  const all = onTheirWay.get(key) ?? new Set();
  onTheirWay.set(key, all.add(send));
  const over = () => {
    all.delete(send);
    if (all.size === 0 && onTheirWay.get(key) === all) onTheirWay.delete(key);
  };
  send.then(over, over);
  return send;
}
/** Every send of it has ended, one way or the other. False: one hasn't, `ms` later. */
export async function sendsSettled(key: string | null, ms: number): Promise<boolean> {
  const until = Date.now() + ms;
  for (;;) {
    const all = key ? [...(onTheirWay.get(key) ?? [])] : [];
    if (all.length === 0) return true;
    if (!(await beforeCutoff(Promise.allSettled(all), until)).done) return false;
  }
}

/** Changed by someone else since: asked again, never done over it. */
export const CHANGED_SINCE = 'BW_CHANGED_SINCE';
const coded = (code: string) => Object.assign(new Error(code), { code });

export type KeptOutcome = { ok: true } | { ok: false; error: unknown; refused?: true };

type TellSubs = (ctx: never) => Promise<() => Promise<unknown>>;
let tellSubs: TellSubs | null = null;
let tellLate: ((ctx: never, deleted: boolean) => void) | null = null;
/**
 * The app's check on the booked subs our email doesn't reach: read before the gig goes off, asked after.
 * `late`: it went off with a send whose answer never came, and nobody was asked for.
 */
export const setGigOffTeller = (fn: TellSubs | null, late: typeof tellLate = null): void => { tellSubs = fn; tellLate = late; };

const WHEN_AND_WHERE = ['event_date', 'start_time', 'venue_name', 'venue_address'];
const ROW = 'id, status, event_type, quote_id, setlist_id, title, event_date, date, start_time, time, end_time, load_in_time, soundcheck_time, venue_name, venue_address, venue_city, notes, indoor_outdoor, estimated_guests, performance_minutes, not_needed, dress_code, set_count, meal_included, meal_time, meal_place, arrival_notes, on_site';

/** Where the gig stands on the server; null: it can't be asked. */
export async function gigStanding(eventId: string): Promise<'on' | 'cancelled' | 'gone' | null> {
  try {
    const row = await gigNow({ eventId }, []);
    return !row ? 'gone' : String(row.status ?? '').toLowerCase() === 'cancelled' ? 'cancelled' : 'on';
  } catch {
    return null;
  }
}

/** The gig as it is now; null: gone. Refused when what was decided on has changed since. */
async function gigNow(p: KeptGigOff, columns: readonly string[]): Promise<EventRow | null> {
  const { data, error } = await supabase.from('events').select(ROW).eq('id', p.eventId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { date, time, ...stored } = data as unknown as EventRow;
  const row: EventRow = { ...stored, event_date: stored.event_date ?? date ?? null, start_time: eventStartTime({ start_time: stored.start_time as string | null, time: time as string | null }) };
  const opened = p.opened;
  if (opened && columns.some((c) => c in opened && !sameUnit(c, opened, row))) throw changedSince();
  return row;
}
const changedSince = (since?: GigSince) => Object.assign(coded(CHANGED_SINCE), { refused: true, ...(since ? { since } : {}) });

const notAdmin = () => Object.assign(new Error(t('Only band admins can do this.')), { refused: true });
/** No row: gone, or this person was taken out of its band and can't see it any more. The second was not done: never said as done. */
async function surelyGone(p: KeptGigOff): Promise<void> {
  const bandId = p.bandId ?? p.opened?.band_id;
  const me = deviceAccount();
  // Kept by an older version, with no band: it can't be told.
  if (!bandId || !me) return;
  const { data, error } = await supabase.from('band_members').select('id').eq('band_id', bandId).eq('user_id', me).eq('is_active', true).limit(1);
  if (error) throw error;
  if (!data?.length) throw notAdmin();
}

export const PRIVATE = ['fee', 'client_name', 'client_phone', 'client_email'];
/** What would go with it, or be left with no gig, added by somebody else after it was deleted here: none of it changes the gig's own row. */
const ADDED = [['event_gear_kits', 'assigned_by'], ['transactions', 'created_by'], ['contracts', 'created_by']] as const;
async function addedSince(p: KeptDelete, row: EventRow): Promise<boolean> {
  if (!p.at) return false;
  if (row.setlist_id && row.setlist_id !== p.setlistId) return true;
  const me = deviceAccount();
  const found = await Promise.all(ADDED.map(([table, by]) => supabase.from(table).select(by).eq('event_id', p.eventId).gt('created_at', p.at!)));
  const failed = found.find((r) => r.error);
  if (failed) throw failed.error;
  return found.some((r, i) => ((r.data ?? []) as unknown as Record<string, string | null>[]).some((x) => x[ADDED[i][1]] !== me));
}

/** Somebody has worked on it since it was deleted here: booked (or put back on), another fee or client, somebody added to its lineup. */
async function workedOnSince(p: KeptDelete, row: EventRow): Promise<boolean> {
  if (!p.opened) return false;
  if (p.status && String(p.status).toUpperCase() !== 'CONFIRMED' && mapEventStatus(row) === 'CONFIRMED') return true;
  const seen = PRIVATE.filter((c) => c in p.opened!);
  if (seen.length > 0) {
    const { data, error } = await getEventPrivate([p.eventId]);
    if (error) throw error;
    const now = data.find((r) => r.event_id === p.eventId)?.private;
    if (now && seen.some((c) => c in now && !sameUnit(c, p.opened!, now))) return true;
  }
  if (await addedSince(p, row)) return true;
  if (!p.lineup) return false;
  const { data, error } = await supabase.from('event_members').select('user_id').eq('event_id', p.eventId);
  if (error) throw error;
  return ((data ?? []) as { user_id: string | null }[]).some((m) => m.user_id && !p.lineup!.includes(m.user_id));
}

async function withSubsTold(ctx: unknown, off: () => Promise<void>): Promise<void> {
  const told = ctx && tellSubs ? await tellSubs(ctx as never).catch(() => null) : null;
  await off();
  void told?.().catch(() => undefined);
}

export async function replayDelete(p: KeptDelete): Promise<KeptOutcome> {
  // Gone already (an earlier send, or another admin): done.
  const row = await gigNow(p, ['title', ...WHEN_AND_WHERE, 'venue_city', 'end_time', 'load_in_time', 'soundcheck_time', 'notes', 'indoor_outdoor', 'estimated_guests', 'performance_minutes', 'not_needed', 'dress_code', ...FOR_BAND_COLUMNS]);
  if (!row) {
    await surelyGone(p);
    if (p.sent && p.subs) tellLate?.(p.subs as never, true);
    return { ok: true };
  }
  if (!p.personalOf && p.opened) {
    if (await workedOnSince(p, row)) throw changedSince();
    const since = await insideSince(p);
    if (since) throw changedSince(since);
  }
  if (p.personalOf) {
    const { error } = await deletePersonalGig(p.eventId, p.personalOf);
    return error ? { ok: false, error } : { ok: true };
  }
  await withSubsTold(p.subs, async () => {
    try {
      await deleteBandEvent({ eventId: p.eventId, status: p.status, setlistId: p.setlistId });
    } catch (e) {
      // Nothing deleted because it went meanwhile (another admin): done, not refused.
      if (!(e instanceof EventNotDeleted) || (await gigNow({ eventId: p.eventId }, []))) throw e;
    }
  });
  return { ok: true };
}

async function replayCancel(p: KeptGigOff): Promise<KeptOutcome> {
  const row = await gigNow(p, WHEN_AND_WHERE);
  if (!row) await surelyGone(p);
  if (!row || String(row.status ?? '').toLowerCase() === 'cancelled') {
    if (row && p.sent && p.subs) tellLate?.(p.subs as never, false);
    return { ok: true };
  }
  await withSubsTold(p.subs, async () => {
    const out = await changeGigStatus(p.eventId, 'cancelled');
    if (out === 'changed') throw changedSince();
    if (out === 'refused') throw notAdmin();
  });
  return { ok: true };
}

async function replayVotes(p: KeptPollVote): Promise<KeptOutcome> {
  const { data: poll, error: readError } = await supabase.from('rehearsal_polls').select('status').eq('id', p.pollId).maybeSingle();
  if (readError) return { ok: false, error: readError };
  if ((poll as { status?: string } | null)?.status !== 'polling') return { ok: false, error: coded('BW_POLL_CLOSED'), refused: true };
  const { votes, declined } = p.overlay;
  if (declined) {
    const { error } = await markPollUnavailable(p.pollId, p.userId, clearedDates(p.overlay));
    return error ? { ok: false, error } : { ok: true };
  }
  for (const [optionId, voted] of Object.entries(votes)) {
    const { error } = await setPollVote(p.pollId, optionId, p.userId, voted);
    if (error) return { ok: false, error };
  }
  if (declined === false && !Object.values(votes).some(Boolean)) {
    const { error } = await clearPollUnavailable(p.pollId, p.userId);
    if (error) return { ok: false, error };
  }
  return { ok: true };
}

const sameStage = (a: StageData, b: StageData): boolean => {
  const [x, y] = [asKept(a), asKept(b)];
  return STAGE_FIELDS.every((f) => sameSection(f, x[f], y[f]));
};

/** Something I had changed and then put back, still as I had changed it on the server (its answer was lost). */
const putBackLeft = (p: KeptStage, theirs: StageData): boolean => {
  const [next, now, from] = [asKept(p.next), asKept(theirs), asKept(p.from ?? p.next)];
  return (p.mine ?? []).map(asKept).some((v) =>
    STAGE_FIELDS.some((f) => !sameSection(f, v[f], from[f]) && sameSection(f, v[f], now[f]) && !sameSection(f, next[f], now[f])));
};

async function replayStage(p: KeptStage): Promise<KeptOutcome> {
  // Ticked and put back: the tick may be on the server.
  const agreedTouched = !p.from || [p.from, ...(p.mine ?? [])].some((v) => v.venueAgreed !== p.next.venueAgreed);
  let expected = p.expected;
  for (let tries = 0; ; tries++) {
    const res = await saveEventStageChecked(p.eventId, p.bandId, p.next, expected, agreedTouched);
    if (res.status === 'saved') return { ok: true };
    if (res.status === 'failed') return { ok: false, error: res.error };
    if (sameStage(p.next, res.theirs)) return { ok: true };
    const earlier = (p.mine ?? []).some((v) => sameStage(v, res.theirs));
    // Nothing of mine is missing there: it went in, and its answer was lost.
    if (!earlier && p.from && !putBackLeft(p, res.theirs) && mineFields(asKept(p.from), asKept(p.next), asKept(res.theirs))?.length === 0) return { ok: true };
    // An earlier version of mine: this one goes over it.
    if (tries > 0 || !earlier) return { ok: false, error: coded(CHANGED_SINCE), refused: true };
    expected = res.revision;
  }
}

/** "Parking: $60", with its kind and its day when those differ. */
const expenseWords = (now: Transaction, mine: Record<string, unknown>): string => {
  const kind = now.category && now.category !== mine.category ? (EXPENSE_LABELS as Record<string, string>)[now.category] : undefined;
  const day = now.date && mine.date && now.date !== mine.date ? shortDay(now.date) : '';
  return [`${now.title}: ${money(now.amount, 'auto', now.currency)}`, kind && t(kind), day].filter(Boolean).join(' · ');
};

export async function replayKeptAction(type: KeptActionType, payload: unknown): Promise<KeptOutcome> {
  switch (type) {
    case 'sub_answer':
      return replaySubAnswer(payload as KeptSubAnswer);
    case 'sub_dates':
      return replaySubDates(payload as KeptSubDates);
    case 'poll_vote':
      return replayVotes(payload as KeptPollVote);
    case 'add_expense': {
      const { row: made, edited, eventId, mine, seen } = payload as KeptExpense;
      // A gig made with no signal has its real id by now.
      const row = 'event_id' in made && eventId ? { ...made, event_id: eventId } : made;
      // "Use mine" corrects the one that is there: deleted since, it isn't made again.
      const { error, already } = seen ? { error: null, already: true } : await addGigExpense(row);
      if (error) return { ok: false, error };
      if (already && edited) {
        const out = await correctSentExpense(row, mine ?? [], seen);
        if (out.changed) return { ok: false, refused: true, error: Object.assign(coded(CHANGED_SINCE), { theirs: { words: expenseWords(out.changed, row), row: out.changed } }) };
        if (out.error) return { ok: false, error: out.error };
      }
      return { ok: true };
    }
    case 'cancel_gig':
      return replayCancel(payload as KeptGigOff);
    case 'save_stage':
      return replayStage(payload as KeptStage);
    case 'share_version':
      return (await shareKeptVersion(payload as KeptVersion)) === 'sent' ? { ok: true } : { ok: false, error: coded(CHANGED_SINCE), refused: true };
    case 'tell_locked_in': {
      const { error } = await tellLockedInNow(payload as KeptLockedIn);
      return error ? { ok: false, error } : { ok: true };
    }
    case 'tell_poll': {
      const { error } = await tellPollNow(payload as KeptPoll);
      return error ? { ok: false, error } : { ok: true };
    }
    case 'tell_lineup': {
      const { eventId, lineup, invite, removal } = payload as KeptLineupNotice;
      try {
        if (lineup) await saveQueuedLineup(eventId, lineup, invite?.actorId);
        if (invite) {
          await sendQueuedInvite(eventId, invite);
          // The gig's page has nobody left to tell.
          invitesSent(eventId, invite.ids);
        }
        if (removal) await sendQueuedRemoval(eventId, removal);
        return { ok: true };
      } catch (error) {
        return { ok: false, error };
      }
    }
  }
}

/** As "Not saved" keeps it: what it was, for which gig, and the whole of it to send again. Votes and notices have nothing to keep. */
export function refusedAction(mutation: { id: string; type: string; payload: unknown }, titleOf: (eventId: string) => string | undefined): RefusedAction | null {
  const { type } = mutation;
  const p = mutation.payload as KeptDelete & KeptExpense;
  if (type === 'share_version') {
    const v = mutation.payload as KeptVersion;
    return { kind: 'action', what: 'version', title: v.title, words: v.band, entry: mutation.id, mutation: { type, payload: mutation.payload } };
  }
  const title = p.title?.trim() || (p.eventId ? titleOf(p.eventId) : undefined) || t('A gig or rehearsal');
  const what = type === 'delete_event' ? 'delete' : type === 'cancel_gig' ? 'cancel' : type === 'add_expense' ? 'expense' : type === 'save_stage' ? 'stage' : null;
  if (!what) return null;
  return { kind: 'action', what, eventId: p.eventId, title, ...(what === 'expense' ? { words: p.words } : {}), entry: mutation.id, mutation: { type, payload: mutation.payload } };
}
