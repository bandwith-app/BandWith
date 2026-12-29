/**
 * Which dates of a rehearsal poll can still be voted for and locked in: today and later. A date counts until its day
 * ends, whatever its start time, as the database (350, bw_unanswered) and the poll's notices (tellPollNow) have it.
 * A poll whose dates have all passed asks nobody for anything; an admin opens it to delete it.
 */
import { todayLocal } from './dates';

interface PollDate {
  proposed_date?: string | null;
}

export const isPollDatePassed = (option: PollDate, today: string = todayLocal()): boolean =>
  !!option.proposed_date && option.proposed_date.slice(0, 10) < today;

export const pollDatesLeft = <O extends PollDate>(options: readonly O[] | null | undefined, today: string = todayLocal()): O[] =>
  (options ?? []).filter((o) => !isPollDatePassed(o, today));

/** Every date has passed; a poll with no dates is not over. */
export const isPollOver = (poll: { options?: readonly PollDate[] | null } | null | undefined, today: string = todayLocal()): boolean =>
  !!poll?.options?.length && pollDatesLeft(poll.options, today).length === 0;

/**
 * The vote is closed by the server's own deadline. Only by that one: worked out here from vote_by, it can be hours off
 * (time zones), and whoever could still vote would not be asked.
 */
export const isVoteClosedByServer = (poll: { vote_deadline?: string | null } | null | undefined, now: Date = new Date()): boolean =>
  !!poll?.vote_deadline && now.getTime() > new Date(poll.vote_deadline).getTime();
