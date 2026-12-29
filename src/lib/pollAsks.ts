import { getRehearsalPoll, isPollVotingClosed, type RehearsalPoll } from '@/lib/services/rehearsalPolls';
import { isPollOver } from '@/lib/pollDates';
import { canVoteInPoll } from '@/lib/pollPermissions';
import { unreadPollNotificationIds } from '@/lib/notificationRouting';

/**
 * Does a poll's notification still wait for my answer? (Owner, Dec 22: opened
 * is not answered.) Read from the poll as the server has it, never from a tap
 * not saved yet. A proposal waits until an admin acts on it, a poll until I
 * vote or say "None work", or its last date has passed. `null`: declined, expired or deleted.
 */
export function pollStillAsks(
  type: string | null | undefined,
  poll: Pick<RehearsalPoll, 'status' | 'options' | 'declined_all' | 'invited_user_ids' | 'vote_deadline'> | null,
  userId: string | null | undefined,
): boolean {
  if (!poll) return false;
  if (poll.status === 'proposed') return true;
  if (type === 'rehearsal_proposal' || poll.status !== 'polling') return false;
  // Closed only by the server's own deadline: worked out here, it can be hours off (time zones).
  const closed = !!poll.vote_deadline && isPollVotingClosed(poll);
  return canVoteInPoll(poll, userId) && !closed && !isPollOver(poll) && !poll.declined_all && !poll.options?.some((o) => o.has_voted);
}

/** The unread notifications of this poll with nothing left to answer. */
export function settledPollNoticeIds<T extends { id: string; type?: string | null; read?: boolean | null; data?: Record<string, unknown> | null }>(
  rows: readonly T[] | null | undefined,
  pollId: string,
  poll: Parameters<typeof pollStillAsks>[1],
  userId: string | null | undefined,
): string[] {
  const ids = new Set(unreadPollNotificationIds(rows, pollId));
  return (rows ?? []).filter((n) => ids.has(n.id) && !pollStillAsks(n.type, poll, userId)).map((n) => n.id);
}

/** "No such poll", as opposed to "could not be read". */
export const isPollGone = (error: unknown): boolean => {
  const e = error as { message?: string; code?: string } | null;
  return !!e && /not found|PGRST116/i.test(`${e.message ?? ''} ${e.code ?? ''}`);
};

/** Whether the start pop-up asks about a poll, like `invitePrompt`: 'ask' too when it can't be read. */
export async function pollPrompt(type: string, pollId: string, userId: string): Promise<'ask' | 'settled'> {
  const { data, error } = await getRehearsalPoll(pollId, userId);
  if (error && !isPollGone(error)) return 'ask';
  return pollStillAsks(type, data, userId) ? 'ask' : 'settled';
}
