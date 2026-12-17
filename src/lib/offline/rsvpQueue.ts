import { respondToEventInvite } from '@/lib/services/events';
import { isOfflineError } from './networkErrors';
import { enqueueMutation, getPendingMutations, isTransientSyncError, type QueuedRsvp } from './syncQueue';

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
  const { data, error } = await respondToEventInvite(membershipId, status);
  if (!error && data) return { kind: 'sent', data };
  if (error && (isOfflineError(error) || isTransientSyncError(error))) return queue(membershipId, status, meta);
  return { kind: 'refused', error: error || new Error('BW_RSVP_REFUSED') };
};

/**
 * The user's answer from the inbox with no signal (Codex audit 12-17, 04 #8): the phone has no
 * membership row for it, so it is kept by event and its row is found when it is sent.
 */
export const queueOwnInviteAnswer = ({ status, meta }: { status: QueuedRsvp['status']; meta: RsvpMeta }): Promise<RsvpOutcome> =>
  queue('', status, meta);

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
