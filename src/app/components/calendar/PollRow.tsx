/**
 * App 2.0 · Calendar: a rehearsal poll or proposal as one row with its one
 * next step (it was a card of about 335 px over the month). The row opens the
 * poll's sheet, where everything the card had is: the dates and who voted,
 * the notes, place and cost, None of these dates, Lock in, Decline, Withdraw, Delete.
 */
import React from 'react';
import { Poll } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { WordsBeside } from '@/app/components/bw/WordsBeside';
import { useCardOpen } from '@/app/hooks/useCardOpen';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { dateName, useT } from '@/lib/i18n';
import { personName } from '@/lib/personName';
import { canVoteInPoll } from '@/lib/pollPermissions';
import { isPollOver, pollDatesLeft } from '@/lib/pollDates';
import { isPollVotingClosed, pollAnsweredCount, type RehearsalPoll } from '@/lib/services/rehearsalPolls';

export type PollStep = 'vote' | 'lock' | 'change' | 'open' | 'build';

/** The one thing the viewer can do next with this poll. */
export function pollStep(poll: RehearsalPoll, userId: string, isAdmin: boolean): PollStep {
  if (poll.status === 'proposed') return isAdmin ? 'build' : 'open';
  // Nothing left to vote or lock in: an admin opens it to delete it.
  if (isPollOver(poll)) return 'open';
  const closed = isPollVotingClosed(poll);
  const mine = poll.declined_all || poll.options?.some((o) => o.has_voted);
  const canVote = canVoteInPoll(poll, userId) && !closed;
  if (canVote && !mine) return 'vote';
  const anyVote = pollDatesLeft(poll.options).some((o) => (o.vote_count || 0) > 0);
  const everyone = pollAnsweredCount(poll) >= (poll.total_members_count || 1);
  // Closed with no votes too: it waits on the admins alone.
  if (isAdmin && (closed || (anyVote && everyone))) return 'lock';
  return canVote ? 'change' : 'open';
}

export const PollRow: React.FC<{
  poll: RehearsalPoll;
  currentUserId: string;
  /** The viewer's role in the poll's band (case 217). */
  isAdmin: boolean;
  /** Its sheet. */
  onOpen: (poll: RehearsalPoll) => void;
  onBuild?: (poll: RehearsalPoll) => void;
}> = ({ poll, currentUserId, isAdmin, onOpen, onBuild }) => {
  const t = useT();
  const step = pollStep(poll, currentUserId, isAdmin);
  const card = useCardOpen(() => onOpen(poll));
  const day = (ymd: string) => {
    const d = new Date(`${ymd.slice(0, 10)}T12:00:00`);
    return `${dateName(d, { weekday: 'short' })}\u00a0${d.getDate()}`;
  };

  const picked = (poll.options ?? []).filter((o) => o.has_voted).map((o) => day(o.proposed_date));
  const top = pollDatesLeft(poll.options).sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0))[0];
  const proposed = poll.status === 'proposed';
  const answered = t('{answered} of {total} answered', { answered: pollAnsweredCount(poll), total: poll.total_members_count || 1 });

  // As on Home and in the inbox: what it is, small; its name, big, whatever its next step.
  const kind = !proposed
    ? t('Rehearsal poll')
    : poll.created_by === currentUserId && !isAdmin
      ? t('Your rehearsal proposal')
      : t('Rehearsal proposal');
  const title = poll.title || t('Untitled rehearsal');
  const mine = poll.declined_all ? t('None of these dates') : picked.length ? t('You picked {dates}', { dates: picked.join(', ') }) : null;
  const meta = proposed
    ? [isAdmin ? personName(poll.creator_profile, t('Band member')) : t('Pending admin')]
    : step === 'vote'
      ? [answered]
      : step === 'lock'
        ? [top?.vote_count ? `${t('Top pick')} ${day(top.proposed_date)}` : t('Voting closed'), answered]
        : [isPollOver(poll) ? t('All the dates have passed') : mine ?? (isPollVotingClosed(poll) ? t('Voting closed') : t('Not invited')), answered];

  const action = step === 'vote' ? t('Vote') : step === 'lock' ? t('Lock in') : step === 'build' ? t('Build poll') : step === 'change' ? t('Change') : t('Open', { context: 'verb' });
  const main = step === 'vote' || step === 'lock' || step === 'build';

  return (
    <li {...card} className="flex flex-wrap items-center gap-3 px-4 py-3 min-h-[72px]" data-testid="poll-row" data-poll-step={step}>
      {/* On a small phone its room is the title's: the dot and the words say what it is. */}
      <span aria-hidden className="max-[359px]:hidden w-11 h-11 rounded-full bg-background/60 dark:bg-black/25 flex items-center justify-center shrink-0 [&_svg]:w-5 [&_svg]:h-5">
        <Poll />
      </span>
      <WordsBeside as="span" lead={56} className="max-[359px]:[--lead:0px]! flex flex-col gap-1">
        <span className="flex items-center gap-2 bw-label-xs text-muted-foreground">
          <span aria-hidden className="w-2 h-2 rounded-full shrink-0 bg-accent-rehearsal" />
          <span className="min-w-0" data-part="kind">{kind}</span>
        </span>
        <span className={cn(ROW_TITLE, '[overflow-wrap:break-word]')} data-name="" data-part="title">{title}</span>
        {/* A line each: joined, the first line ended on a loose dot. */}
        {meta.filter(Boolean).map((line, i) => (
          <span key={i} className="bw-label-sm text-muted-foreground [overflow-wrap:break-word]">{line}</span>
        ))}
      </WordsBeside>
      <button
        type="button"
        data-card-primary
        onClick={() => (step === 'build' && onBuild ? onBuild(poll) : onOpen(poll))}
        aria-label={`${action}: ${title}, ${kind}`}
        className={cn(
          'shrink-0 ml-auto min-h-11 px-4 rounded-full bw-label-sm whitespace-nowrap cursor-pointer active:scale-[var(--press-scale,0.97)] transition-transform',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
          main ? 'bg-accent text-accent-foreground' : 'border-[1.5px] border-foreground/40 text-foreground',
        )}
      >
        {action}
      </button>
    </li>
  );
};
