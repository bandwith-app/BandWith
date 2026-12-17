import { answerOwnInvite, respondToEventInvite } from '@/lib/services/events';
import { isOfflineError } from './networkErrors';
import { enqueueMutation, getPendingMutations, isTransientSyncError, removeMutation, type DroppedMutation, type QueuedRsvp } from './syncQueue';

/**
 * The user's own answer to an event invite, with or without signal (C-14,
 * audit 12-15). Offline, or when the request dies on the network, the
 * answer is kept on this phone and sent on reconnect (syncQueue 'rsvp');
 * a refusal from the server comes back as `refused`, so the caller puts the
 * old answer back on screen instead of showing a yes nobody received.
 */
export type RsvpOutcome =
  | { kind: 'sent'; data: any }
  | { kind: 'queued' }
  | { kind: 'refused'; error: unknown }
  /** Offline and the phone would not store it either: nothing was kept. */
  | { kind: 'not_stored'; error: unknown };

export interface RsvpMeta {
  eventId: string;
  title?: string;
  bandId?: string;
  eventType?: QueuedRsvp['eventType'];
  date?: string;
  /** The start time the answer is for (null: none set): with the date, checked before a queued answer is sent. */
  startTime?: string | null;
  /** A later date of a repeating rehearsal the answer was given on (`date` is then the series' first date, M4). */
  occurrence?: string;
  previousStatus?: string;
}

const queue = async (membershipId: string, status: QueuedRsvp['status'], meta: RsvpMeta): Promise<RsvpOutcome> => {
  const payload: QueuedRsvp = { membershipId, status, ...meta };
  try {
    await enqueueMutation('rsvp', payload);
    return { kind: 'queued' };
  } catch (error) {
    return { kind: 'not_stored', error };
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
  if (!online) return queue(membershipId, status, meta);
  // 265: written only if the event is still what the member saw (H12), else they answer again.
  if (meta.eventId) {
    const r = await answerOwnInvite(meta.eventId, status, { day: meta.date, start: meta.startTime, occurrence: meta.occurrence });
    if (!r.missing) {
      if (r.error) {
        if (isOfflineError(r.error) || isTransientSyncError(r.error)) return queue(membershipId, status, meta);
        return { kind: 'refused', error: r.error };
      }
      if (r.data?.result === 'moved') return { kind: 'refused', error: Object.assign(new Error('BW_RSVP_DATE_MOVED'), { code: 'BW_RSVP_DATE_MOVED' }) };
      if ((r.data?.result === 'saved' || r.data?.result === 'unchanged') && r.data.member) {
        await forgetWaitingAnswers(meta.eventId, membershipId);
        return { kind: 'sent', data: r.data.member };
      }
      return { kind: 'refused', error: new Error('BW_RSVP_REFUSED') };
    }
  }
  const { data, error } = await respondToEventInvite(membershipId, status);
  if (!error && data) {
    await forgetWaitingAnswers(meta.eventId, membershipId);
    return { kind: 'sent', data };
  }
  if (error && (isOfflineError(error) || isTransientSyncError(error))) return queue(membershipId, status, meta);
  return { kind: 'refused', error: error || new Error('BW_RSVP_REFUSED') };
};

/**
 * The user's answer from the inbox with no signal (Codex audit 12-17, 04 #8): the phone has no
 * membership row for it, so it is kept by event and its row is found when it is sent.
 */
export const queueOwnInviteAnswer = ({ status, meta }: { status: QueuedRsvp['status']; meta: RsvpMeta }): Promise<RsvpOutcome> =>
  queue('', status, meta);

/**
 * An answer saved online supersedes the ones still waiting on this phone for the same invite
 * (M5): sent later, an older one would overwrite it. Best effort: never throws.
 */
export const forgetWaitingAnswers = async (eventId: string | undefined, membershipId?: string): Promise<void> => {
  if (!eventId && !membershipId) return;
  try {
    const waiting = (await getPendingMutations()).filter(
      (m) => m.type === 'rsvp' && ((!!eventId && m.payload?.eventId === eventId) || (!!membershipId && m.payload?.membershipId === membershipId)),
    );
    for (const m of waiting) await removeMutation(m.id);
  } catch (err) {
    console.warn('[rsvpQueue] could not clear the answers waiting for', eventId, err);
  }
};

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
