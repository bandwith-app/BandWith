import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { applyVoteOverlay, PollVoteSync, type PollLike, type VoteStep } from '@/lib/pollVoteSync';
import { deviceAccount } from '@/lib/deviceAccount';
import { hold as holdWrite } from '@/lib/heldWrites';
import { beforeCutoff, SEND_CUTOFF_MS } from '@/lib/offline/cutoff';
import { isKeepable, waitingAction } from '@/lib/offline/keptActions';
import { actionKey, trackSend } from '@/lib/offline/keptActionReplay';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { requestSync } from '@/lib/offline/syncNow';
import { enqueueMutation, subscribeToSyncQueue } from '@/lib/offline/syncQueue';
import { clearPollUnavailable, markPollUnavailable, setPollVote } from '@/lib/services/rehearsalPolls';

/** After the last write, how long the tapped answers win over a poll that doesn't show them yet. */
const HOLD_MS = 8000;
/** No signal, or no answer in time: the vote is kept. */
const NO_ANSWER = new Error('no answer');

/**
 * The poll with the viewer's taps applied at once (lib/pollVoteSync), and the
 * taps themselves. `onSaved` runs once every tapped answer is on the server
 * (refetch there); `onFailed` after a write failed and the taps were undone.
 * Writes still finish when the component closes meanwhile. With no signal the
 * answers wait on this device (`waiting`, `onKept`), also after the app is
 * closed; `onSent` once they left it.
 */
export function useOptimisticPollVotes<P extends PollLike | null>(
  poll: P,
  userId: string,
  opts: { onSaved?: () => void; onFailed?: (step: VoteStep, error: unknown) => void; onKept?: () => void; onSent?: () => void } = {}
) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const pollRef = useRef(poll);
  pollRef.current = poll;
  const pollId = poll?.id;

  const sync = useMemo(
    () =>
      new PollVoteSync(
        async (step): Promise<{ error: unknown }> => {
          if (!pollId) return { error: null };
          if (!getIsNetworkOnline()) return { error: NO_ANSWER };
          const answer = await beforeCutoff<{ error: unknown }>(
            // Known to be on its way: what is kept after it never crosses it.
            trackSend<{ error: unknown }>(actionKey('poll_vote', { pollId }), step.kind === 'vote'
              ? setPollVote(pollId, step.optionId, userId, step.voted)
              : step.kind === 'none'
                ? markPollUnavailable(pollId, userId, step.optionIds)
                : clearPollUnavailable(pollId, userId)),
            Date.now() + SEND_CUTOFF_MS,
          );
          return answer.done ? answer.value : { error: NO_ANSWER };
        },
        {},
        async (overlay, error) => {
          if (!pollId || (error && error !== NO_ANSWER && !isKeepable(error))) return false;
          await enqueueMutation('poll_vote', { pollId, userId, overlay }, undefined, { owner: userId });
          if (getIsNetworkOnline()) requestSync();
          return true;
        },
        (overlay) => (pollId && deviceAccount() === userId ? holdWrite({ kind: 'tap', key: `poll_vote:${pollId}`, type: 'poll_vote', payload: { pollId, userId, overlay } }) : null),
      ),
    [pollId, userId]
  );

  const holdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    /** Shown until the poll read again shows it, a while at most. */
    const hold = () => {
      sync.reconcile(pollRef.current);
      if (holdRef.current) clearTimeout(holdRef.current);
      holdRef.current = setTimeout(() => sync.expire(), HOLD_MS);
    };
    sync.setListener({
      change: rerender,
      kept: () => optsRef.current.onKept?.(),
      sent: () => {
        hold();
        optsRef.current.onSent?.();
      },
      saved: () => {
        hold();
        optsRef.current.onSaved?.();
      },
      failed: (step, error) => optsRef.current.onFailed?.(step, error),
    });
    return () => {
      if (holdRef.current) clearTimeout(holdRef.current);
      // Closed with writes in flight: they finish, and the parent still refreshes / hears of a failure.
      sync.setListener({
        saved: () => optsRef.current.onSaved?.(),
        failed: (step, error) => optsRef.current.onFailed?.(step, error),
        kept: () => optsRef.current.onKept?.(),
      });
    };
  }, [sync]);

  // Answers kept on this device, now or before the app was closed; and once they are sent.
  useEffect(() => {
    if (!pollId) return;
    let alive = true;
    const off = subscribeToSyncQueue(() => {
      void waitingAction('poll_vote', { pollId }).then((kept) => {
        if (!alive) return;
        if (kept?.userId === userId) sync.restore(kept.overlay);
        else sync.release();
      });
    });
    return () => {
      alive = false;
      off();
    };
  }, [sync, pollId, userId]);

  // A fetched poll that shows the tapped answers takes over.
  useEffect(() => {
    sync.reconcile(poll);
  }, [sync, poll]);

  const overlay = sync.overlay;
  const shown = useMemo(
    () => (poll ? applyVoteOverlay(poll as NonNullable<P>, overlay, userId) : poll) as P,
    [poll, overlay, userId]
  );

  const toggleVote = useCallback(
    (optionId: string) => {
      const p = pollRef.current;
      if (p) sync.toggle(p, optionId);
    },
    [sync]
  );
  const markNoneWork = useCallback(() => {
    const p = pollRef.current;
    if (p) sync.noneWork(p);
  }, [sync]);

  return { poll: shown, toggleVote, markNoneWork, saving: sync.busy, waiting: sync.waiting };
}
