import { answerOwnInvite, readOwnAnswerRow, respondToEventInvite, type EventMember } from '@/lib/services/events';
import type { SeriesSeen } from '@/lib/inviteWhen';
import { hold, kept as keptHere, type Held, type ToHold } from '@/lib/heldWrites';
import { deviceAccount } from '@/lib/deviceAccount';
import { isOfflineError } from './networkErrors';
import { beforeCutoff, SEND_CUTOFF_MS } from './cutoff';
import {
  answersLeftCount, enqueueMutation, forgetOwnAnswerRequest, getPendingMutations, isAnswerSending, isOtherAccountError, isTransientSyncError,
  markAnswerSending, newerOtherAnswer, ownAnswerRequests, removeAnswerRequest, removeMutation, reserveOwnAnswerRequest,
  type AnswerRow, type DroppedMutation, type QueuedRsvp,
} from './syncQueue';

/**
 * The user's own answer to an event invite, with or without signal (C-14,
 * audit 12-15), from Event Detail and the inbox alike. Offline, or when the
 * request dies on the network, the answer is kept on this phone and sent on
 * reconnect (syncQueue 'rsvp'); a refusal from the server comes back as
 * `refused`, so the caller puts the old answer back on screen instead of
 * showing a yes nobody received.
 *
 * Every answer, sent at once or kept, carries the row as the phone read it
 * before the answer and this phone's requests begun before it (265): it is
 * written over those, never over a newer answer (Codex rev3 of #703 #4 #5).
 * An answer is this phone's from the moment it is begun, before anything is
 * read (rev4 #1); one sent at once is kept until its reply comes, so a reply
 * lost, the app closed meanwhile too, is sent again as itself (rev4 #6). All
 * of it for the account that gave it (rev4 #2).
 */
export type RsvpOutcome =
  /** Saved: `previous` is the answer it replaced on the server (what the admins are told about). */
  | { kind: 'sent'; data: any; previous?: string | null; unchanged?: boolean; requestId?: string }
  | { kind: 'queued' }
  | { kind: 'refused'; error: unknown; row?: AnswerRow }
  /** A newer answer of this user, given on this phone after this one, stands: nothing to say. */
  | { kind: 'overtaken' }
  /** Offline and the phone would not store it either: nothing was kept. */
  | { kind: 'not_stored'; error: unknown };

export interface RsvpMeta {
  eventId: string;
  title?: string;
  bandId?: string;
  eventType?: QueuedRsvp['eventType'];
  /** The day shown (a date of a repeating rehearsal, the one answered on). */
  date?: string;
  /** The start time the answer is for (null: none set): with the date, checked before it is written. */
  startTime?: string | null;
  previousStatus?: string;
  /** The row's responded_at as this phone has it (null: none): an answer kept here is written only over that. */
  seenAt?: string | null;
  /** The inbox: when the invitation answered was made. */
  invitedAt?: string;
  /** The series as the member saw it (265: another cadence or first date since is 'moved'). */
  series?: SeriesSeen;
  /** Case 116: a note written with an answer kept on this phone; sent with it. */
  note?: string;
}

/** A new id for one answer (265's p_request). */
export const newAnswerRequestId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

type RsvpCode = 'BW_RSVP_DATE_MOVED' | 'BW_RSVP_SUPERSEDED' | 'BW_RSVP_REFUSED' | 'BW_RSVP_OTHER_ACCOUNT';
/** Errors (codes) of an answer that was not written, and why (the caller says it). */
export const rsvpError = (code: RsvpCode) => Object.assign(new Error(code), { code });

/**
 * An answer in words this device can keep from the tap (heldWrites.ts): the app closed before it is
 * saved, the queue takes it over with the id it was given, so the band's admins hear it once.
 */
export const answerOp = (membershipId: string, status: QueuedRsvp['status'], meta: RsvpMeta, requestId = newAnswerRequestId()): ToHold => ({
  kind: 'tap', key: `answer:${meta.eventId}`, type: 'rsvp', payload: { membershipId, status, ...meta, requestId } satisfies QueuedRsvp,
});
/** Kept by its row already (its Undo), or from now on. */
const holdAnswer = (owner: string, membershipId: string, status: QueuedRsvp['status'], meta: RsvpMeta): { requestId: string; held: Held | null } => {
  const onRow = keptHere('tap').find((o) => o.key === `answer:${meta.eventId}`)?.payload as QueuedRsvp | undefined;
  const requestId = onRow?.requestId && onRow.status === status ? onRow.requestId : newAnswerRequestId();
  const byRow = requestId === onRow?.requestId && !meta.note;
  return { requestId, held: byRow || deviceAccount() !== owner ? null : hold(answerOp(membershipId, status, meta, requestId)) };
};

/** Has this phone begun an answer for the event since `own` was taken (other than `requestId`)? */
export const newerOwnAnswer = async (eventId: string, own: string[], requestId: string, owner?: string | null): Promise<boolean> =>
  (await ownAnswerRequests(eventId, owner)).some((id) => id !== requestId && !own.includes(id));

/**
 * Kept on this phone. `own`: this phone's requests for the event begun before this answer. It is
 * this phone's before it is stored (rev4 #1), and not once it isn't (rev4 #4).
 */
const queue = async (
  owner: string, membershipId: string, status: QueuedRsvp['status'], meta: RsvpMeta, requestId: string, own: string[],
): Promise<RsvpOutcome> => {
  const payload: QueuedRsvp = { membershipId, status, ...meta, requestId, own: own.filter((x) => x !== requestId) };
  try {
    await enqueueMutation('rsvp', payload, undefined, { owner });
    return { kind: 'queued' };
  } catch (error) {
    await forgetOwnAnswerRequest(meta.eventId, requestId, owner);
    if (isOtherAccountError(error)) return { kind: 'refused', error: rsvpError('BW_RSVP_OTHER_ACCOUNT') };
    return { kind: 'not_stored', error };
  }
};

interface Waiting { id: string; requestId?: string; status?: string }
/** The answers waiting for this invite, oldest first. */
const waitingFor = async (eventId: string | undefined, membershipId?: string): Promise<Waiting[]> => {
  if (!eventId && !membershipId) return [];
  try {
    return (await getPendingMutations())
      .filter((m) => m.type === 'rsvp' && ((!!eventId && m.payload?.eventId === eventId) || (!!membershipId && m.payload?.membershipId === membershipId)))
      .map((m) => ({ id: m.id, requestId: m.payload?.requestId, status: m.payload?.status }));
  } catch {
    return [];
  }
};

/**
 * The user's own answer. `owner`: the account signed in when it was given (nothing is sent or
 * kept for another one). `membershipId`: the row answered (Event Detail), or '' (the inbox: the
 * row is found by event and account).
 */
export const sendOrQueueRsvp = async (answer: {
  owner: string;
  membershipId: string;
  status: QueuedRsvp['status'];
  online: boolean;
  meta: RsvpMeta;
}): Promise<RsvpOutcome> => {
  const { requestId, held } = holdAnswer(answer.owner, answer.membershipId, answer.status, answer.meta);
  try {
    return await sendOrQueue(answer, requestId);
  } finally {
    held?.done();
  }
};

const sendOrQueue = async ({ owner, membershipId, status, online, meta }: Parameters<typeof sendOrQueueRsvp>[0], tapped: string): Promise<RsvpOutcome> => {
  const eventId = meta.eventId;
  // This phone's from now on, before anything is read (rev4 #1), placed after the ones begun before
  // it in one step, in the order answers are given (rev5 #2): `own`, those before it (rev3 #4 #5).
  let waiting: Waiting[] = [];
  let again = false;
  let reserved: { requestId: string; before: string[] };
  try {
    reserved = await reserveOwnAnswerRequest(eventId, owner, async () => {
    if (!online) return tapped;
    waiting = await waitingFor(eventId, membershipId);
    // The same answer kept from before, its reply never came: sent again as itself, so it gets its
    // first reply (rev2 #10, rev3 #8), after a restart too.
    const last = waiting[waiting.length - 1];
    again = !!last?.requestId && last.status === status && !isAnswerSending(last.requestId);
    return again ? last!.requestId! : tapped;
    }, status);
  } catch (error) {
    // This phone's answers can't be read: neither sent nor kept (rev6 #5).
    return { kind: 'not_stored', error };
  }
  const { requestId, before: own } = reserved;
  if (!online) return queue(owner, membershipId, status, meta, requestId, own);
  // Older ones, waiting: dropped once this one is written (rev2 #8). Kept while it is on its way:
  // newer, they stay.
  const older = waiting.filter((w) => w.requestId !== requestId).map((w) => w.id);
  markAnswerSending(requestId, true);
  try {
    return await sendNow({ owner, membershipId, status, meta, requestId, own: own.filter((x) => x !== requestId), older, again });
  } finally {
    markAnswerSending(requestId, false);
  }
};

const sendNow = async ({ owner, membershipId, status, meta, requestId, own, older, again }: {
  owner: string; membershipId: string; status: QueuedRsvp['status']; meta: RsvpMeta;
  requestId: string; own: string[]; older: string[]; again: boolean;
}): Promise<RsvpOutcome> => {
  const eventId = meta.eventId;
  const transient = (e: unknown) => isOfflineError(e) || isTransientSyncError(e);
  // Known to have written nothing: no longer this phone's (rev4 #4). A request sent before (again)
  // may have: it stays.
  const notWritten = async (sent: boolean) => {
    if (sent || !again) await forgetOwnAnswerRequest(eventId, requestId, owner);
  };
  // No answer in 4 s counts as no signal: the tap is kept, never a spinner (Dec 23).
  const read = await beforeCutoff(readOwnAnswerRow(eventId, membershipId ? { memberId: membershipId } : { userId: owner }), Date.now() + SEND_CUTOFF_MS);
  const row: Awaited<ReturnType<typeof readOwnAnswerRow>> = read.done ? read.value : { data: null, error: new TypeError('request timed out') };
  if (row.error) {
    // No signal: kept with what this phone has (its row as last read).
    // Kept with the row as the member saw it (none known: never answered, rev6 #4).
    if (transient(row.error)) return keepForLater(owner, { membershipId, status, ...meta, seenAt: meta.seenAt ?? null, requestId, own }, older, { kept: false, sent: again });
    await notWritten(false);
    return { kind: 'refused', error: row.error };
  }
  // Begun on this phone while the row was read: that one is newer, this one goes nowhere (rev4 #1).
  if (await newerOwnAnswer(eventId, own, requestId, owner)) {
    await notWritten(false);
    if (again) await removeAnswerRequest(requestId, owner);
    return { kind: 'overtaken' };
  }
  const memberId = membershipId || row.data?.id || '';
  // The row as read now: written over it, or over this phone's earlier requests, nothing newer (rev3 #5).
  // Written only over the row as the member saw it when answering (rev5 #3: a read after a newer
  // answer from another device would take that one as seen); read now when the caller had none.
  const seenAt = meta.seenAt !== undefined ? meta.seenAt : (row.data?.responded_at ?? null);
  const payload: QueuedRsvp = { ...meta, membershipId: memberId, status, seenAt, requestId, own };
  // Kept before it goes (rev4 #6), for its account only (rev4 #2).
  let kept = true;
  try {
    await enqueueMutation('rsvp', payload, undefined, { owner, keepOthers: true });
  } catch (error) {
    if (isOtherAccountError(error)) {
      await notWritten(false);
      return { kind: 'refused', error: rsvpError('BW_RSVP_OTHER_ACCOUNT') };
    }
    kept = false;
  }
  const r = await answerOwnInvite(eventId, status, {
    day: meta.date ?? null, start: meta.startTime, requestId, memberId: memberId || undefined, invitedAt: meta.invitedAt,
    seenAt: payload.seenAt, own, user: owner, series: meta.series,
  });
  if (r.missing) {
    await removeAnswerRequest(requestId, owner);
    const before = await answerAsBefore(memberId, status, row.data?.status ?? null, older);
    // No signal: kept, as an answer to 265 would be.
    if (before.kind === 'refused' && transient(before.error)) return keepForLater(owner, payload, older, { kept: false, sent: true });
    return before;
  }
  if (r.error) {
    // The reply never came: it may be written. Kept, and sent again as itself.
    if (transient(r.error)) return keepForLater(owner, payload, older, { kept, sent: true });
    await removeAnswerRequest(requestId, owner);
    await notWritten(true);
    return { kind: 'refused', error: r.error };
  }
  // A reply: not sent again.
  await removeAnswerRequest(requestId, owner);
  const result = r.data?.result;
  const member = r.data?.member;
  const rowNow = member?.status ? { eventId, status: String(member.status) } : undefined;
  if ((result === 'saved' || result === 'unchanged') && member) {
    await forgetAnswers(older);
    // Written, and an answer begun after it on this phone too: that one is what the admins hear and
    // the screen shows (rev5 #8).
    if (await newerOtherAnswer(eventId, own, requestId, status, owner)) return { kind: 'overtaken' };
    return { kind: 'sent', data: member, previous: r.data?.previous ?? null, unchanged: result === 'unchanged', requestId };
  }
  await notWritten(true);
  if (result === 'moved') return { kind: 'refused', error: rsvpError('BW_RSVP_DATE_MOVED'), row: rowNow };
  if (result === 'stale' && (await newerOwnAnswer(eventId, own, requestId, owner))) return { kind: 'overtaken' };
  if (result === 'replaced' || result === 'stale') return { kind: 'refused', error: rsvpError('BW_RSVP_SUPERSEDED'), row: rowNow };
  if (result === 'other_user') return { kind: 'refused', error: rsvpError('BW_RSVP_OTHER_ACCOUNT') };
  return { kind: 'refused', error: rsvpError('BW_RSVP_REFUSED'), row: rowNow };
};

/** Before 265 is on the server: written as before. */
const answerAsBefore = async (memberId: string, status: QueuedRsvp['status'], before: string | null, older: string[]): Promise<RsvpOutcome> => {
  if (!memberId) return { kind: 'refused', error: rsvpError('BW_RSVP_REFUSED') };
  const { data, error } = await respondToEventInvite(memberId, status);
  if (!error && data) {
    await forgetAnswers(older);
    return { kind: 'sent', data, previous: before, unchanged: before === status };
  }
  return { kind: 'refused', error: error || rsvpError('BW_RSVP_REFUSED') };
};

/**
 * The reply never came: kept with its id (sent again, it gets the same reply: rev2 #10), in place
 * of the older ones waiting, unless this phone was given an answer after it, kept or sent (rev2 #8,
 * rev3 #4): that one stands, this one is not kept.
 */
const keepForLater = async (
  owner: string, payload: QueuedRsvp, older: string[],
  /** kept: its copy is in the queue already; sent: it may have reached the server (it stays this phone's). */
  { kept, sent }: { kept: boolean; sent: boolean },
): Promise<RsvpOutcome> => {
  const requestId = payload.requestId!;
  // Never sent, and not kept either: it wrote nothing, it is not this phone's (rev4 #4).
  const notWritten = async () => {
    if (!sent) await forgetOwnAnswerRequest(payload.eventId, requestId, owner);
  };
  const now = await waitingFor(payload.eventId, payload.membershipId);
  const newer = now.some((w) => w.requestId !== requestId && !older.includes(w.id))
    || (await newerOwnAnswer(payload.eventId, payload.own || [], requestId, owner));
  if (newer) {
    if (kept) await removeAnswerRequest(requestId, owner);
    await notWritten();
    return { kind: 'overtaken' };
  }
  try {
    await enqueueMutation('rsvp', payload, undefined, { owner });
    return { kind: 'queued' };
  } catch (error) {
    if (isOtherAccountError(error)) {
      await notWritten();
      return { kind: 'refused', error: rsvpError('BW_RSVP_OTHER_ACCOUNT') };
    }
    // Its copy kept before it went is still there: sent from it (after the ones before it).
    if (kept) return { kind: 'queued' };
    await notWritten();
    return { kind: 'not_stored', error };
  }
};

/**
 * The user's answer from the inbox with no signal (Codex audit 12-17, 04 #8): the phone may have no
 * membership row for it, so it is kept by event and its row is found when it is sent.
 */
export const queueOwnInviteAnswer = async (
  { owner, status, meta, membershipId, requestId: tapped }: { owner: string; status: QueuedRsvp['status']; meta: RsvpMeta; membershipId?: string; /** Tapped before the app closed: the id it was given then. */ requestId?: string },
): Promise<RsvpOutcome> => {
  const { requestId, held } = tapped ? { requestId: tapped, held: null } : holdAnswer(owner, membershipId || '', status, meta);
  // The row this phone has for it, if any: sent for that row only (265 'replaced' otherwise).
  return reserveOwnAnswerRequest(meta.eventId, owner, () => requestId, status).then(
    ({ before }) => queue(owner, membershipId || '', status, meta, requestId, before),
    (error): RsvpOutcome => ({ kind: 'not_stored', error }),
  ).finally(() => held?.done());
};

/**
 * The answers that were waiting when an answer saved online was given (M5, rev2 #8): older, sent
 * later they would be refused as stale anyway. Only those: one kept while it was on its way is
 * newer and stays. Best effort: never throws.
 */
export const forgetAnswers = async (ids: string[]): Promise<void> => {
  for (const id of ids) {
    try {
      await removeMutation(id);
    } catch (err) {
      console.warn('[rsvpQueue] could not clear the answer waiting as', id, err);
    }
  }
};

/**
 * Is an answer for this event kept on this phone, not sent yet (case 298: not asked again, after
 * the app is reopened too)? An unreadable queue: no.
 */
export const answerWaits = async (eventId: string): Promise<boolean> =>
  (await pendingRsvps().catch(() => [] as QueuedRsvp[])).some((r) => r.eventId === eventId);

/**
 * The answers waiting now, for a lineup read begun at `since` (answersLeftCount()): null when an
 * answer left the queue meanwhile (Codex rev5 of #703 #6). The read is from before that answer was
 * sent or refused: it is read again rather than shown with answers that wait no more.
 */
export const waitingSince = async (since: number): Promise<QueuedRsvp[] | null> => {
  const waiting = await pendingRsvps().catch(() => [] as QueuedRsvp[]);
  return since === answersLeftCount() ? waiting : null;
};

/** The answers waiting for this invite now (ids), to clear once the one given now is saved. */
export const waitingAnswers = async (eventId: string | undefined, membershipId?: string): Promise<string[]> =>
  (await waitingFor(eventId, membershipId)).map((w) => w.id);

/**
 * The hidden events with the declines that were dropped on replay shown again (M6): a decline
 * given offline hides the event at once; dropped (date moved, refused, too many tries) it was
 * never sent, so the event is the member's again. Every dropped decline of the batch.
 */
export const unhideUnsentDeclines = (hidden: string[], dropped: DroppedMutation[]): string[] => {
  const unsent = new Set(
    dropped
      .filter((d) => d.mutation.type === 'rsvp' && (d.mutation.payload as QueuedRsvp | undefined)?.status === 'declined')
      .map((d) => (d.mutation.payload as QueuedRsvp).eventId)
      .filter(Boolean),
  );
  return unsent.size === 0 ? hidden : hidden.filter((id) => !unsent.has(id));
};

/**
 * The user's own answers on screen put back for the answers dropped on replay (Codex rev3 of #703
 * #7): an answer shown at once when given was never written, so the one before it shows again,
 * even if the lineup can't be read again right now (the cached one keeps the shown answer).
 */
export const rollBackUnsentAnswers = <M extends { userId: string; status?: string }>(
  map: Record<string, M[]>, dropped: DroppedMutation[], userId: string | undefined,
): Record<string, M[]> => {
  if (!userId) return map;
  const back = new Map<string, string>();
  for (const d of dropped) {
    if (d.mutation.type !== 'rsvp') continue;
    const p = d.mutation.payload as QueuedRsvp | undefined;
    if (p?.eventId) back.set(p.eventId, p.previousStatus || 'pending');
  }
  if (back.size === 0) return map;
  const next = { ...map };
  for (const [eventId, status] of back) {
    if (next[eventId]) next[eventId] = next[eventId].map((m) => (m.userId === userId ? { ...m, status } : m));
  }
  return next;
};

/**
 * The open gig page's own answer when a sync pass dropped one for it (never written): the answer
 * before it, to show again. Null: none of the dropped ones was for this event.
 */
export const pageAnswerAfterDropped = (dropped: DroppedMutation[], eventId: string | undefined): 'pending' | 'confirmed' | 'declined' | 'maybe' | null => {
  const mine = eventId
    ? dropped.find((d) => d.mutation.type === 'rsvp' && (d.mutation.payload as QueuedRsvp | undefined)?.eventId === eventId)
    : undefined;
  return mine ? (((mine.mutation.payload as QueuedRsvp).previousStatus || 'pending') as 'pending') : null;
};

/** The open gig page's own answer as the server has it after a sync pass, unless one still waits. */
export const pageAnswerFromServer = (rows: AnswerRow[], eventId: string | undefined, waiting: string[]): 'pending' | 'confirmed' | 'declined' | 'maybe' | null => {
  if (!eventId || waiting.includes(eventId)) return null;
  return ((rows.find((r) => r.eventId === eventId)?.status as 'pending' | undefined) ?? null);
};

/**
 * The user's own answers as the server has them after a sync pass (265's member row, Codex rev4 of
 * #703 #4 #5), for the events with no answer of theirs still waiting on this phone (`waiting`):
 * that one shows until it is sent. Applied after the roll-back of the dropped ones: the server's
 * answer wins over the one this phone had before.
 */
export const withServerAnswers = <M extends { userId: string; status?: string }>(
  map: Record<string, M[]>, rows: AnswerRow[], userId: string | undefined, waiting: string[] = [],
): Record<string, M[]> => {
  if (!userId || rows.length === 0) return map;
  const skip = new Set(waiting);
  let next = map;
  for (const r of rows) {
    if (skip.has(r.eventId) || !next[r.eventId]) continue;
    if (next === map) next = { ...map };
    next[r.eventId] = next[r.eventId].map((m) => (m.userId === userId ? { ...m, status: r.status } : m));
  }
  return next;
};

/**
 * The events hidden at once on a decline shown again when the server has another answer of the
 * user's for them (a decline never written: rev4 #4), unless an answer still waits for them.
 */
export const unhideServerAnswered = (hidden: string[], rows: AnswerRow[], waiting: string[] = []): string[] => {
  const skip = new Set(waiting);
  const shown = new Set(rows.filter((r) => r.status !== 'declined' && !skip.has(r.eventId)).map((r) => r.eventId));
  return shown.size === 0 ? hidden : hidden.filter((id) => !shown.has(id));
};

/**
 * The user's own row for an event opened (final audit #13): the server's; when it can't be read
 * (no signal), the one in this phone's lineup, so the answers stay possible offline (kept for
 * later) instead of a screen that shows "accepted" and can't answer. The row its page showed
 * (`shown`) comes first, unless the lineup has changed since it was read (`lineupNews`: asked
 * again on a new date, taken off the gig). With the answer of theirs still waiting for it
 * (`waiting`): that is the one shown, whichever row was found.
 */
export const openedMembership = (
  eventId: string,
  userId: string,
  fetched: { data: EventMember | null; error: unknown },
  cached: readonly { userId: string; memberId?: string; status?: string; respondedAt?: string | null; fee?: number }[] | undefined,
  pending: readonly QueuedRsvp[],
  shown?: EventMember | null,
  lineupNews = false,
): { membership: EventMember | null; waiting?: QueuedRsvp } => {
  let row = fetched.data;
  if (!row && fetched.error) {
    const mine = cached?.find((m) => m.userId === userId && !!m.memberId);
    if (shown && (!lineupNews || mine?.status === shown.status)) row = shown;
    else if (mine) {
      row = {
        id: mine.memberId!, event_id: eventId, user_id: userId, status: (mine.status || 'pending') as EventMember['status'],
        fee: mine.fee, responded_at: mine.respondedAt ?? undefined, created_at: '',
      };
    }
  }
  if (!row) return { membership: null };
  const id = row.id;
  const waiting = pending.find((r) => r.membershipId === id || (!r.membershipId && r.eventId === eventId));
  return { membership: waiting ? { ...row, status: waiting.status } : row, waiting };
};

/** Is the user's answer to this event another one in the newer lineup, or gone from it? (Not when the older one had none.) */
export const lineupAnswerChanged = (
  before: readonly { userId: string; status?: string }[] | undefined,
  now: readonly { userId: string; status?: string }[] | undefined,
  userId: string,
): boolean => !!before && before.find((m) => m.userId === userId)?.status !== now?.find((m) => m.userId === userId)?.status;

/** Invite answers waiting on this phone for signal, oldest first. */
export const pendingRsvps = async (): Promise<QueuedRsvp[]> =>
  (await getPendingMutations())
    // Not one on its way now (its kept copy, rev4 of #703 #6): it isn't waiting for signal.
    .filter((m) => m.type === 'rsvp' && !isAnswerSending(m.payload?.requestId))
    .map((m) => m.payload as QueuedRsvp);

/**
 * The lineup map with the user's own answers that still wait for signal:
 * the answer given shows (not the old one fetched from the server or the cache).
 */
export const withWaitingAnswers = <M extends { userId: string; status?: string }>(
  map: Record<string, M[]>,
  waiting: QueuedRsvp[],
  userId: string | undefined
): Record<string, M[]> => {
  if (!userId || waiting.length === 0) return map;
  const next = { ...map };
  for (const r of waiting) {
    const list = next[r.eventId];
    if (!list) continue;
    next[r.eventId] = list.map((m) => (m.userId === userId ? { ...m, status: r.status } : m));
  }
  return next;
};
