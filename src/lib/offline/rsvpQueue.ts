import { answerOwnInvite, readOwnAnswerRow, respondToEventInvite } from '@/lib/services/events';
import type { SeriesSeen } from '@/lib/inviteWhen';
import { isOfflineError } from './networkErrors';
import {
  enqueueMutation, getPendingMutations, isTransientSyncError, ownAnswerRequests, rememberOwnAnswerRequest, removeMutation,
  type DroppedMutation, type QueuedRsvp,
} from './syncQueue';

/**
 * The user's own answer to an event invite, with or without signal (C-14,
 * audit 12-15). Offline, or when the request dies on the network, the
 * answer is kept on this phone and sent on reconnect (syncQueue 'rsvp');
 * a refusal from the server comes back as `refused`, so the caller puts the
 * old answer back on screen instead of showing a yes nobody received.
 *
 * Every answer, sent at once or kept, carries the row as the phone read it
 * before the answer and this phone's requests begun before it (265): it is
 * written over those, never over a newer answer (Codex rev3 of #703 #4 #5).
 */
export type RsvpOutcome =
  /** Saved: `previous` is the answer it replaced on the server (what the admins are told about). */
  | { kind: 'sent'; data: any; previous?: string | null; unchanged?: boolean }
  | { kind: 'queued' }
  | { kind: 'refused'; error: unknown }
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
}

/** A new id for one answer (265's p_request). */
export const newAnswerRequestId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

/** Errors (codes) of an answer that was not written, and why (the caller says it). */
export const rsvpError = (code: 'BW_RSVP_DATE_MOVED' | 'BW_RSVP_SUPERSEDED' | 'BW_RSVP_REFUSED') => Object.assign(new Error(code), { code });

/** Has this phone begun an answer for the event since `own` was taken (other than `requestId`)? */
export const newerOwnAnswer = async (eventId: string, own: string[], requestId: string): Promise<boolean> =>
  (await ownAnswerRequests(eventId)).some((id) => id !== requestId && !own.includes(id));

/** `own`: this phone's requests for the event begun before this answer. */
const queue = async (
  membershipId: string, status: QueuedRsvp['status'], meta: RsvpMeta, requestId: string, own: string[],
): Promise<RsvpOutcome> => {
  const payload: QueuedRsvp = { membershipId, status, ...meta, requestId, own: own.filter((x) => x !== requestId) };
  try {
    await enqueueMutation('rsvp', payload);
    // An answer given after this one lists it as this phone's: written over it, not refused (rev3 #5).
    await rememberOwnAnswerRequest(meta.eventId, requestId);
    return { kind: 'queued' };
  } catch (error) {
    return { kind: 'not_stored', error };
  }
};

/** The waiting answers for this invite (ids), oldest first. */
const waitingFor = async (eventId: string | undefined, membershipId?: string): Promise<string[]> => {
  if (!eventId && !membershipId) return [];
  try {
    return (await getPendingMutations())
      .filter((m) => m.type === 'rsvp' && ((!!eventId && m.payload?.eventId === eventId) || (!!membershipId && m.payload?.membershipId === membershipId)))
      .map((m) => m.id);
  } catch {
    return [];
  }
};

export const sendOrQueueRsvp = async ({
  membershipId,
  status,
  online,
  meta,
}: {
  membershipId: string;
  status: QueuedRsvp['status'];
  online: boolean;
  meta: RsvpMeta;
}): Promise<RsvpOutcome> => {
  const requestId = newAnswerRequestId();
  // This phone's requests for the event begun before this one (rev3 #4 #5).
  const own = await ownAnswerRequests(meta.eventId);
  if (!online) return queue(membershipId, status, meta, requestId, own);
  // The answers already waiting for this invite: older than this one (rev2 #8). Answers kept while
  // this one is on its way are newer, and stay.
  const older = await waitingFor(meta.eventId, membershipId);
  // 265: written only if the event is still what the member saw (H12), on this row (rev2 #7), over
  // the row as read now or this phone's earlier requests, nothing newer (rev3 #5).
  if (meta.eventId) {
    const row = await readOwnAnswerRow(meta.eventId, { memberId: membershipId || undefined });
    if (row.error) {
      if (isOfflineError(row.error) || isTransientSyncError(row.error)) return queueUnlessNewer(membershipId, status, meta, requestId, older, own);
      return { kind: 'refused', error: row.error };
    }
    const read = { ...meta, seenAt: row.data?.responded_at ?? null };
    await rememberOwnAnswerRequest(meta.eventId, requestId);
    const r = await answerOwnInvite(meta.eventId, status, {
      day: meta.date ?? null, start: meta.startTime, requestId, memberId: membershipId || undefined,
      seenAt: read.seenAt, own, series: meta.series,
    });
    if (!r.missing) {
      if (r.error) {
        if (isOfflineError(r.error) || isTransientSyncError(r.error)) return queueUnlessNewer(membershipId, status, read, requestId, older, own);
        return { kind: 'refused', error: r.error };
      }
      const result = r.data?.result;
      if (result === 'moved') return { kind: 'refused', error: rsvpError('BW_RSVP_DATE_MOVED') };
      if (result === 'stale' && (await newerOwnAnswer(meta.eventId, own, requestId))) return { kind: 'overtaken' };
      if (result === 'replaced' || result === 'stale') return { kind: 'refused', error: rsvpError('BW_RSVP_SUPERSEDED') };
      if ((result === 'saved' || result === 'unchanged') && r.data?.member) {
        await forgetAnswers(older);
        return { kind: 'sent', data: r.data.member, previous: r.data.previous ?? null, unchanged: result === 'unchanged' };
      }
      return { kind: 'refused', error: rsvpError('BW_RSVP_REFUSED') };
    }
  }
  const { data, error } = await respondToEventInvite(membershipId, status);
  if (!error && data) {
    await forgetAnswers(older);
    return { kind: 'sent', data };
  }
  if (error && (isOfflineError(error) || isTransientSyncError(error))) return queueUnlessNewer(membershipId, status, meta, requestId, older, own);
  return { kind: 'refused', error: error || rsvpError('BW_RSVP_REFUSED') };
};

/**
 * The reply never came: kept with its id (sent again, it gets the same reply: rev2 #10), unless
 * this phone was given an answer after it, kept or sent (rev2 #8, rev3 #4): that one stands, this
 * one is not kept.
 */
const queueUnlessNewer = async (
  membershipId: string, status: QueuedRsvp['status'], meta: RsvpMeta, requestId: string, older: string[], own: string[],
): Promise<RsvpOutcome> => {
  const now = await waitingFor(meta.eventId, membershipId);
  if (now.some((id) => !older.includes(id)) || (await newerOwnAnswer(meta.eventId, own, requestId))) return { kind: 'overtaken' };
  return queue(membershipId, status, meta, requestId, own);
};

/**
 * The user's answer from the inbox with no signal (Codex audit 12-17, 04 #8): the phone has no
 * membership row for it, so it is kept by event and its row is found when it is sent.
 */
export const queueOwnInviteAnswer = async (
  { status, meta, membershipId }: { status: QueuedRsvp['status']; meta: RsvpMeta; membershipId?: string },
): Promise<RsvpOutcome> =>
  // The row this phone has for it, if any: sent for that row only (265 'replaced' otherwise).
  queue(membershipId || '', status, meta, newAnswerRequestId(), await ownAnswerRequests(meta.eventId));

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

/** The answers waiting for this invite now (ids), to clear once the one given now is saved. */
export const waitingAnswers = (eventId: string | undefined, membershipId?: string): Promise<string[]> => waitingFor(eventId, membershipId);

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

/** Invite answers waiting on this phone for signal, oldest first. */
export const pendingRsvps = async (): Promise<QueuedRsvp[]> =>
  (await getPendingMutations()).filter((m) => m.type === 'rsvp').map((m) => m.payload as QueuedRsvp);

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
