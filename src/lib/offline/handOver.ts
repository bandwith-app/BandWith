/**
 * The app was closed before a tap was saved (heldWrites.ts): the offline queue takes it over, as if it
 * had been made with no signal. From there on it is the queue's: shown as waiting, sent once (each
 * goes with the id it was tapped with), never over what somebody else did since, and said in its words.
 */
import { keepUntold, resendUntold, type AnswerNoticeInput } from '../answerNotice';
import { deviceAccount } from '../deviceAccount';
import { kept, type HeldOp } from '../heldWrites';
import { queueLiveOp, readLiveOutbox, writeLiveOutbox } from '../liveOutbox';
import { saveProfileChoice } from '../livePackStatus';
import type { RehearsalNote } from '../rehearsalNotes';
import { queueNoteOp } from '../rehearsalNotesOutbox';
import { isBandNews, tellKept } from '../tellBand';
import { setCountsIn, type CountsIn } from '../services/countsIn';
import { isNoAnswer, isOfflineError } from './networkErrors';
import { pendingRsvps, queueOwnInviteAnswer } from './rsvpQueue';
import { requestSync } from './syncNow';
import { enqueueMutation, type OfflineMutation, type QueuedRsvp } from './syncQueue';

type Tap = Extract<HeldOp, { kind: 'tap' }>;

/** True: the queue has something new to send. Throws: it stays, for the next time. */
async function take(op: Tap, userId: string): Promise<boolean> {
  switch (op.type) {
    case 'rsvp': {
      const { membershipId, status, requestId, own: _own, ...meta } = op.payload as QueuedRsvp;
      // The same answer waits already, from before: that one goes.
      if ((await pendingRsvps()).some((r) => r.eventId === meta.eventId && r.status === status && r.date === meta.date && r.startTime === meta.startTime && r.requestId !== requestId)) return true;
      const out = await queueOwnInviteAnswer({ owner: userId, membershipId, status, meta, requestId });
      if (out.kind !== 'queued') throw new Error('answer not kept');
      return true;
    }
    // The answer is saved, the admins may not have heard: told once, by the answer's id.
    case 'untold':
      keepUntold(op.payload as AnswerNoticeInput);
      void resendUntold(userId);
      return false;
    case 'myNoteDelete':
      if (!queueLiveOp(userId, { kind: 'noteDelete', ...(op.payload as { id: string; songId: string }) })) throw new Error('note not kept');
      return false;
    case 'rehearsalNoteDelete':
      if (!queueNoteOp(userId, { kind: 'delete', ...(op.payload as { id: string; was?: RehearsalNote[] }) })) throw new Error('note not kept');
      return false;
    case 'countIn': {
      const { bandId, by } = op.payload as { bandId: string; by?: CountsIn };
      // Kept by an app that still asked "4 3 2 1 or 1 2 3 4": nothing to save any more.
      if (!by) return false;
      const { error } = await setCountsIn(bandId, by);
      if (error && (isOfflineError(error) || isNoAnswer(error))) throw error;
      return false;
    }
    case 'livePack':
      if (typeof navigator !== 'undefined' && !navigator.onLine) throw new Error('no signal');
      await saveProfileChoice(userId, op.payload as { auto?: boolean; askedAt?: string });
      return false;
    default:
      await enqueueMutation(op.type as OfflineMutation['type'], op.payload, undefined, { owner: userId });
      return true;
  }
}

let going: Promise<void> | null = null;
/** The taps no open page is sending any more. With or without signal: the lists show them as waiting from now on. */
export function handOver(userId: string): Promise<void> {
  going ??= (async () => {
    let queued = false;
    for (const op of kept('tap', userId).filter((o) => !o.held && !isBandNews(o))) {
      if (deviceAccount() !== userId) break;
      try {
        queued = (await take(op, userId)) || queued;
      } catch (error) {
        console.warn('[handOver] kept for the next time:', op.type, error);
        continue;
      }
      const same = JSON.stringify(op);
      writeLiveOutbox(userId, readLiveOutbox(userId).filter((o) => JSON.stringify(o) !== same));
    }
    // What the band was still to hear: nothing waits for it.
    void tellKept(userId);
    if (queued) requestSync();
  })().finally(() => (going = null));
  return going;
}
