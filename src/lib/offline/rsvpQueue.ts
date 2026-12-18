import { answerOwnInvite, respondToEventInvite } from '@/lib/services/events';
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
 */
export type RsvpOutcome =
  /** Saved: `previous` is the answer it replaced on the server (what the admins are told about). */
  | { kind: 'sent'; data: any; previous?: string | null; unchanged?: boolean }
  | { kind: 'queued' }
  | { kind: 'refused'; error: unknown }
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

const queue = async (membershipId: string, status: QueuedRsvp['status'], meta: RsvpMeta, requestId: string): Promise<RsvpOutcome> => {
  // The phone's own requests for this event so far: a change of the row by them is not someone else's.
  const own = await ownAnswerRequests(meta.eventId);
  const payload: QueuedRsvp = { membershipId, status, ...meta, requestId, own: own.filter((x) => x !== requestId) };
  try {
    await enqueueMutation('rsvp', payload);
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
  if (!online) return queue(membershipId, status, meta, requestId);
  // The answers already waiting for this invite: older than this one (rev2 #8). Answers kept while
  // this one is on its way are newer, and stay.
  const older = await waitingFor(meta.eventId, membershipId);
  // 265: written only if the event is still what the member saw (H12), on this row (rev2 #7).
  if (meta.eventId) {
    await rememberOwnAnswerRequest(meta.eventId, requestId);
    const r = await answerOwnInvite(meta.eventId, status, { day: meta.date ?? null, start: meta.startTime, requestId, memberId: membershipId || undefined });
    if (!r.missing) {
      if (r.error) {
        if (isOfflineError(r.error) || isTransientSyncError(r.error)) return queueUnlessNewer(membershipId, status, meta, requestId, older);
        return { kind: 'refused', error: r.error };
      }
      const result = r.data?.result;
      if (result === 'moved') return { kind: 'refused', error: rsvpError('BW_RSVP_DATE_MOVED') };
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
  if (error && (isOfflineError(error) || isTransientSyncError(error))) return queueUnlessNewer(membershipId, status, meta, requestId, older);
  return { kind: 'refused', error: error || rsvpError('BW_RSVP_REFUSED') };
};

/**
 * The reply never came: kept with its id (sent again, it gets the same reply: rev2 #10), unless
 * an answer was kept while it was on its way: that one is newer and stands (rev2 #8).
 */
const queueUnlessNewer = async (
  membershipId: string, status: QueuedRsvp['status'], meta: RsvpMeta, requestId: string, older: string[],
): Promise<RsvpOutcome> => {
  const now = await waitingFor(meta.eventId, membershipId);
  if (now.some((id) => !older.includes(id))) return { kind: 'queued' };
  return queue(membershipId, status, meta, requestId);
};

/**
 * The user's answer from the inbox with no signal (Codex audit 12-17, 04 #8): the phone has no
 * membership row for it, so it is kept by event and its row is found when it is sent.
 */
export const queueOwnInviteAnswer = ({ status, meta }: { status: QueuedRsvp['status']; meta: RsvpMeta }): Promise<RsvpOutcome> =>
  queue('', status, meta, newAnswerRequestId());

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
