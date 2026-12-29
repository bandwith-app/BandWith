import { AwayOnDates } from '@/app/components/event/AlsoThatDay';
import React from 'react';
import { PillButton } from '@/app/components/bw/Form';
import { STEP_PADS, StepPad } from '@/app/components/bw/Blocks';
import { haptic } from '@/lib/haptics';
import { dateName, useT } from '@/lib/i18n';
import { clockRange } from '@/lib/clock';
import { canVoteInPoll } from '@/lib/pollPermissions';
import { isPollOver, pollDatesLeft } from '@/lib/pollDates';
import { isPollVotingClosed, type RehearsalPoll } from '@/lib/services/rehearsalPolls';
import { useOptimisticPollVotes } from '@/app/hooks/useOptimisticPollVotes';

/** Pads on the row; a poll with more dates has the rest in its sheet. */
const ON_ROW = 6;
const WIDE_PILL = 'min-w-0 px-4 whitespace-normal leading-tight h-auto min-h-11 py-2';

/**
 * A rehearsal poll's dates, on the row that asks (Home's Your turn, the inbox).
 * Tap every date that works: each is saved as it is tapped, and tapped again it
 * is taken back. "Done" puts the row away. Passed dates are not offered, and a
 * vote given on one stays.
 */
export const PollPads: React.FC<{
  poll: RehearsalPoll;
  userId: string;
  /** First date tapped, so the row stays until Done. */
  onTouched: () => void;
  touched: boolean;
  onDone: () => void;
  /** The poll's sheet: everyone's answers, the place, the notes. */
  onOpen: () => void;
  onUpdated?: () => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}> = ({ poll: read, userId, onTouched, touched, onDone, onOpen, onUpdated, onShowToast }) => {
  const t = useT();
  const { poll, toggleVote, markNoneWork, waiting } = useOptimisticPollVotes(read, userId, {
    onSaved: onUpdated,
    onSent: onUpdated,
    onFailed: () => onShowToast?.(t('Failed to update vote. Please try again.'), 'error'),
  });
  if (isPollOver(poll)) return <p className="bw-body-sm text-muted-foreground">{t('All the dates have passed')}</p>;
  const closed = isPollVotingClosed(poll);
  if (closed || !canVoteInPoll(poll, userId)) {
    return <p className="bw-body-sm text-muted-foreground">{closed ? t('Voting has closed. An admin will lock in a date.') : t("You're not on this poll's invite list, so you can't vote.")}</p>;
  }
  const options = pollDatesLeft(poll.options).sort((a, b) => `${a.proposed_date} ${a.start_time ?? ''}`.localeCompare(`${b.proposed_date} ${b.start_time ?? ''}`));
  const shown = options.length > ON_ROW ? options.slice(0, ON_ROW - 1) : options;
  const none = !!poll.declined_all;
  // "Wed" says it all for this month's dates; any later one: "Wed Dec".
  const month = new Date().getMonth();
  const withMonth = options.some((o) => new Date(`${o.proposed_date}T12:00:00`).getMonth() !== month);
  const act = (fn: () => void) => () => {
    haptic.selection();
    onTouched();
    fn();
  };
  return (
    <div className="flex flex-col gap-2 min-w-0" data-card-ignore data-testid="poll-pads">
      <p className="bw-body-sm text-muted-foreground">{t('Tap every date that works')}</p>
      <div className={STEP_PADS} role="group" aria-label={poll.title || t('Rehearsal poll')}>
        {shown.map((o) => {
          const d = new Date(`${o.proposed_date}T12:00:00`);
          return (
            <StepPad
              key={o.id}
              onCard
              selected={!!o.has_voted}
              day={dateName(d, withMonth ? { weekday: 'short', month: 'short' } : { weekday: 'short' })}
              date={d.getDate()}
              time={clockRange(o.start_time, o.end_time)}
              onClick={act(() => toggleVote(o.id))}
            />
          );
        })}
        {options.length > shown.length && (
          <button type="button" onClick={onOpen} className="rounded-[16px] px-3 py-2.5 border-[1.5px] border-foreground/40 bw-label-sm text-left">
            {t('{count} more', { count: options.length - shown.length })}
          </button>
        )}
      </div>
      <AwayOnDates dates={options.map((o) => o.proposed_date)} />
      <div className="flex flex-wrap gap-2">
        <PillButton size="md" fullWidth={false} variant={none ? 'dark' : 'outline'} aria-pressed={none} className={`flex-[1_1_auto] ${WIDE_PILL}`} onClick={act(markNoneWork)}>
          {t('None of these dates')}
        </PillButton>
        {touched && (
          <PillButton size="md" fullWidth={false} className="flex-[1_1_6rem] min-w-0 px-4" onClick={onDone}>
            {t('Done')}
          </PillButton>
        )}
      </div>
      {waiting && (
        <p role="status" className="bw-body-sm text-muted-foreground">
          {t('Saved on this device, sent when you’re back online.')}
        </p>
      )}
    </div>
  );
};

/**
 * The dates still being read: their place, as tall as a line of them, so that when they come no row under
 * this one moves from under the finger. Its button opens the poll meanwhile.
 */
export const PollPadsComing: React.FC<{ label: string; name: string; onOpen: () => void }> = ({ label, name, onOpen }) => {
  const t = useT();
  return (
    <div className="flex flex-col gap-2 min-w-0" data-card-ignore data-testid="poll-pads-coming">
      <p className="bw-body-sm text-muted-foreground">{t('Tap every date that works')}</p>
      <div className={STEP_PADS} aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className="min-w-0 flex rounded-[16px] bg-foreground/[0.06] [&>*]:invisible">
            <StepPad onCard disabled day="—" date={0} time="—" />
          </div>
        ))}
      </div>
      <PillButton size="md" variant="outline" className={WIDE_PILL} onClick={onOpen} aria-label={`${label}: ${name}`}>
        {label}
      </PillButton>
    </div>
  );
};
