/**
 * Who a lineup saved now adds or takes off is told by the phone after it is saved. The app closed in
 * between, they heard nothing and nobody knew (journeys, Dec 26, as for a rehearsal locked in): so what
 * to tell is kept in the queue before the save, taken out once told, and sent when the app opens again
 * if it is still there: once each (the notices' fixed ids), and as things are then (sendQueuedInvite,
 * sendQueuedRemoval). While the app is open the save itself tells them, or its page offers Try again.
 */
import { deviceAccount } from '@/lib/deviceAccount';
import { newLocalId } from '@/lib/sessionUser';
import type { LineupRow } from '@/lib/services/eventMemberMoney';
import type { QueuedInvite } from './queuedInvite';
import type { QueuedRemoval } from './queuedRemoval';
import { isNoAnswer, isOfflineError } from './networkErrors';
import { requestSync } from './syncNow';
import { changeQueuedMutation, enqueueMutation, markAnswerSending, removeQueuedMutations, type OfflineMutation } from './syncQueue';

export interface LineupToTell {
  /** A new gig's lineup, until it is saved: closed before that, the gig had nobody on it and nobody was asked. */
  lineup?: LineupRow[];
  invite?: QueuedInvite;
  removal?: QueuedRemoval;
}
export interface KeptLineupNotice extends LineupToTell { eventId: string; title?: string; requestId: string }

export interface LineupNotice {
  /** Before the lineup is written. Best effort: a full device never stops a save. */
  keep: (tell: LineupToTell) => Promise<void>;
  /** Tells them now; told, there is nothing left to keep. */
  tell: <T extends { error: unknown } | void>(what: keyof LineupToTell, send: () => Promise<T>) => Promise<T>;
  /** That part is settled: told, or nobody to tell. */
  done: (what: keyof LineupToTell) => Promise<void>;
  /** Nothing to tell: it was not saved, or it waits in the queue with its own notices. */
  drop: () => Promise<void>;
}

export function lineupNotice(eventId: string, title?: string): LineupNotice {
  const requestId = `lineup:${newLocalId()}`;
  const isThis = (m: OfflineMutation) => m.type === 'tell_lineup' && m.payload?.requestId === requestId;
  let kept: LineupToTell = {};
  let there = false;
  const write = async (next: LineupToTell): Promise<void> => {
    kept = next;
    const owner = deviceAccount();
    if (!owner) return;
    if (!next.lineup && !next.invite && !next.removal) {
      if (there) await removeQueuedMutations(isThis);
      there = false;
      markAnswerSending(requestId, false);
      return;
    }
    const payload: KeptLineupNotice = { eventId, title, requestId, ...next };
    if (there) return void (await changeQueuedMutation(isThis, () => payload).catch(() => undefined));
    // Not said as waiting, nor sent by a sync, while this app is at it.
    markAnswerSending(requestId, true);
    there = !!(await enqueueMutation('tell_lineup', payload, undefined, { owner }).catch(() => undefined));
  };
  const done = async (what: keyof LineupToTell) => {
    if (kept[what]) await write({ ...kept, [what]: undefined });
  };
  return {
    keep: (tell) => write({ ...kept, ...tell }),
    tell: async (what, send) => {
      const sent = await send();
      if (!sent?.error) await done(what);
      else if (isOfflineError(sent.error) || isNoAnswer(sent.error)) {
        // The signal went: it waits with the rest, and goes by itself.
        markAnswerSending(requestId, false);
        requestSync();
      }
      return sent;
    },
    done,
    drop: () => write({}),
  };
}
