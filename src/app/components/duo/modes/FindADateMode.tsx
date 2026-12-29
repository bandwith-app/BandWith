import React, { useMemo } from 'react';
import { STEP_PADS, StepPad } from '@/app/components/bw';
import { Check, Lock } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { isPollDatePassed, isPollOver, pollDatesLeft } from '@/lib/pollDates';
import { isPollVotingClosed, type RehearsalPoll, type RehearsalPollOption } from '@/lib/services/rehearsalPolls';
import { FoldSplit } from '../FoldSplit';
import { DeckButton, DeckHeading, ModeEmpty, clockText, dayLabel, initialsOf } from './shared';
import { personName } from '@/lib/personName';
import { pollRepeatText } from '@/lib/pollRepeat';
import { useT } from '@/lib/i18n';

/**
 * Find a date (an open rehearsal poll in Laptop pose). Display: members ×
 * candidate days, the best day lit, "N of M voted". Deck: your own day pads
 * to toggle, then Lock (admin) or Done (member).
 *
 * Data is the poll from `getRehearsalPoll` (src/lib/services/rehearsalPolls)
 * with its options' `votes`; the caller performs the writes
 * (`togglePollVote`, `finalizePollIntoRehearsal`) exactly as
 * RehearsalPollVoteSheet does.
 */

export interface PollMember {
  id: string;
  name: string;
}

export interface FindADateModeProps {
  poll: RehearsalPoll | null;
  /** Band members (rows). Without it, the rows are the people who voted plus you. */
  members?: PollMember[];
  currentUserId: string;
  isAdmin: boolean;
  loading?: boolean;
  /** Option whose vote is being saved: its pad is disabled meanwhile. */
  votingOptionId?: string | null;
  /** False for someone not on the poll's invite list (098): the pads are read-only. */
  canVote?: boolean;
  onToggleVote: (optionId: string) => void;
  /** Admin: confirm the best option as the rehearsal. */
  onLock?: (optionId: string) => void;
  locking?: boolean;
  /** "None of these dates": the member can't make any date (Laptop pose: the sheet's own button is under the split). */
  onNoneWork?: () => void;
  noneWorkOn?: boolean;
  /** A write that failed (273/274): said above the pads, with Try again. */
  notice?: React.ReactNode;
  /** Member: finished voting. */
  onDone?: () => void;
  /** The poll's own sheet, under the split: every date to lock, who voted, place and notes, Delete poll. */
  onDetails?: () => void;
  /** Closes the poll (admins, whose Deck shows Lock instead of Done). */
  onClose?: () => void;
  /** See FoldSplit. Default 186: over the poll modal (120) and vote sheet (184/185), under the rail. */
  zIndex?: number;
}

const sortOptions = (options: RehearsalPollOption[]) =>
  [...options].sort((a, b) => a.proposed_date.localeCompare(b.proposed_date) || a.start_time.localeCompare(b.start_time));

/** The option still to come with most votes (earliest wins ties); null when none has one. Exported for tests. */
export function bestOption(options: RehearsalPollOption[]): RehearsalPollOption | null {
  let best: RehearsalPollOption | null = null;
  for (const o of sortOptions(pollDatesLeft(options))) {
    const n = o.vote_count ?? o.votes?.length ?? 0;
    if (n > 0 && (!best || n > (best.vote_count ?? best.votes?.length ?? 0))) best = o;
  }
  return best;
}

const timeRange = (o: RehearsalPollOption) => {
  const s = clockText(o.start_time);
  const e = clockText(o.end_time ?? null);
  return s && e ? `${s}–${e}` : s ?? undefined;
};

export const FindADateMode: React.FC<FindADateModeProps> = ({
  poll,
  members,
  currentUserId,
  isAdmin,
  loading,
  votingOptionId,
  canVote: allowedToVote = true,
  onToggleVote,
  onLock,
  locking,
  onDone,
  onDetails,
  onClose,
  onNoneWork,
  noneWorkOn,
  notice,
  zIndex = 186,
}) => {
  const t = useT();
  const options = useMemo(() => sortOptions(poll?.options ?? []), [poll?.options]);

  const rows: PollMember[] = useMemo(() => {
    if (members && members.length > 0) return members;
    const seen = new Map<string, PollMember>();
    for (const o of options) {
      for (const v of o.votes ?? []) {
        if (!seen.has(v.user_id)) {
          seen.set(v.user_id, { id: v.user_id, name: personName(v.profile) });
        }
      }
    }
    if (!seen.has(currentUserId)) seen.set(currentUserId, { id: currentUserId, name: t('You') });
    return [...seen.values()];
  }, [members, options, currentUserId, t]);

  const votedBy = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const o of options) {
      const set = new Set((o.votes ?? []).map((v) => v.user_id));
      // The optimistic toggle updates has_voted before votes reload.
      if (o.has_voted) set.add(currentUserId);
      else set.delete(currentUserId);
      map.set(o.id, set);
    }
    return map;
  }, [options, currentUserId]);

  // Votes as tapped here, and who said "None of these dates": the same count as in the Calendar and on Home.
  const answered = useMemo(() => {
    const all = new Set<string>();
    votedBy.forEach((s) => s.forEach((id) => all.add(id)));
    poll?.unavailable?.forEach((u) => all.add(u.user_id));
    return all.size;
  }, [votedBy, poll?.unavailable]);
  const total = poll?.total_members_count || rows.length;
  const best = bestOption(options);
  const isOpen = !!poll && !['proposed', 'confirmed', 'cancelled', 'expired'].includes(poll.status);
  const canVote = isOpen && allowedToVote;
  // After the vote-by deadline (117) votes are closed; an admin can still lock in.
  const over = isOpen && isPollOver(poll);
  const votingClosed = over || (isOpen && isPollVotingClosed(poll));

  const showNoneWork = allowedToVote && !votingClosed && !!onNoneWork;

  const repeats = pollRepeatText(t, poll?.carry);

  const display = !poll ? (
    <div className="bw-fold-pad min-h-full flex items-center">
      <ModeEmpty title={loading ? t('Loading the poll…') : t('No open poll')} />
    </div>
  ) : (
    <div className="bw-fold-pad flex flex-col gap-3 pt-3 pb-4">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="bw-label-sm uppercase text-muted-foreground">{t('Find a date')}</p>
          <h1 className="bw-h2 line-clamp-2 [overflow-wrap:anywhere]">{poll.title || t('Rehearsal')}</h1>
          {repeats && <p className="bw-body-sm text-muted-foreground">{repeats}</p>}
        </div>
        <p className="bw-label-md shrink-0" aria-live="polite">
          {t('{answered} of {total} answered', { answered, total })}
        </p>
      </div>
      {options.length === 0 ? (
        <ModeEmpty title={t('No dates proposed yet')} />
      ) : (
        <div className="overflow-x-auto -mx-1 px-1">
          <table className="w-full border-separate border-spacing-1">
            <thead>
              <tr>
                <th scope="col" className="sr-only">{t('Member')}</th>
                {options.map((o) => {
                  const isBest = best?.id === o.id;
                  return (
                    <th
                      key={o.id}
                      scope="col"
                      className={cn('rounded-[12px] px-1 py-1.5 text-center align-bottom', isBest && 'bg-accent text-accent-foreground', isPollDatePassed(o) && 'text-muted-foreground')}
                    >
                      <span className="block bw-label-xs uppercase">{dayLabel(o.proposed_date, { weekday: 'short' })}</span>
                      <span className="block bw-num">{dayLabel(o.proposed_date, { day: 'numeric' })}</span>
                      <span className="block bw-label-xs opacity-85">{clockText(o.start_time)}</span>
                      {isBest && <span className="sr-only">{t('Best day')}</span>}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <th scope="row" className="text-left pr-2 font-normal">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-muted flex items-center justify-center bw-label-xs shrink-0" aria-hidden>
                        {initialsOf(m.name)}
                      </span>
                      <span className="bw-body-sm truncate max-w-[9rem]">{m.id === currentUserId ? t('You') : m.name}</span>
                    </span>
                  </th>
                  {options.map((o) => {
                    const yes = votedBy.get(o.id)?.has(m.id) ?? false;
                    const isBest = best?.id === o.id;
                    return (
                      <td key={o.id} className="p-0">
                        <span
                          className={cn('block h-7 rounded-[8px]', yes ? (isBest ? 'bg-accent' : 'bg-foreground') : 'bg-muted')}
                          aria-label={yes ? t('Available') : t('No vote')}
                          role="img"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const deck = (
    <div className="flex flex-col gap-3 px-4 pt-3 pb-3 min-h-full">
      <DeckHeading trailing={best ? <span className="bw-label-md">{t('Best: {day}', { day: dayLabel(best.proposed_date) })}</span> : undefined}>
        {votingClosed ? t('Voting closed') : t('Your vote')}
      </DeckHeading>
      {over && <p className="bw-body-sm text-muted-foreground">{t('All the dates have passed')}</p>}
      {notice}
      {!poll || options.length === 0 ? (
        <ModeEmpty title={loading ? t('Loading…') : t('Nothing to vote on')} className="py-2" />
      ) : (
        <div className={STEP_PADS}>
          {options.map((o) => (
            <StepPad
              key={o.id}
              day={dayLabel(o.proposed_date, { weekday: 'short' }).toUpperCase()}
              date={dayLabel(o.proposed_date, { day: 'numeric' })}
              time={timeRange(o)}
              votes={rows.map((m) => votedBy.get(o.id)?.has(m.id) ?? false)}
              selected={!!o.has_voted}
              passed={isPollDatePassed(o)}
              disabled={!canVote || votingClosed || votingOptionId === o.id}
              onClick={() => {
                haptic.tap();
                onToggleVote(o.id);
              }}
            />
          ))}
        </div>
      )}
      <div className="mt-auto flex flex-col gap-2">
        {(showNoneWork || (poll && onDetails)) && (
          <div className={cn('grid gap-2', showNoneWork && poll && onDetails ? 'grid-cols-2' : 'grid-cols-1')}>
            {showNoneWork && (
              <DeckButton tone="outline" aria-pressed={!!noneWorkOn} onClick={() => { haptic.selection(); onNoneWork?.(); }}>
                {t('None of these dates')}
              </DeckButton>
            )}
            {poll && onDetails && (
              <DeckButton tone="outline" onClick={() => { haptic.tap(); onDetails(); }}>
                {isAdmin && !over ? t('Details · Lock in') : t('Details')}
              </DeckButton>
            )}
          </div>
        )}
        {isAdmin && onLock ? (
          // The sheet's own X is under the split: Close sits next to Lock.
          <div className={cn('grid gap-2', onClose ? 'grid-cols-[2fr_3fr]' : 'grid-cols-1')}>
            {onClose && (
              <DeckButton tone="outline" onClick={() => { haptic.tap(); onClose(); }}>
                {t('Close')}
              </DeckButton>
            )}
            <DeckButton
              tone="accent"
              disabled={!best || !isOpen || locking}
              onClick={() => {
                if (!best) return;
                haptic.medium();
                onLock(best.id);
              }}
            >
              <Lock className="w-5 h-5" />
              {best ? t('Lock {day}', { day: dayLabel(best.proposed_date) }) : t('Lock a date')}
            </DeckButton>
          </div>
        ) : onDone ? (
          <DeckButton tone="inverse" onClick={() => { haptic.tap(); onDone(); }}>
            <Check className="w-5 h-5" /> {t('Done')}
          </DeckButton>
        ) : null}
      </div>
    </div>
  );

  return <FoldSplit zIndex={zIndex} displayLabel={t('Availability')} deckLabel={t('Your vote')} display={display} deck={deck} />;
};

export default FindADateMode;
