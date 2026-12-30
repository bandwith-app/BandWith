import { LinkedText } from '@/app/components/ui/LinkedText';
import { clearFormDraft, formDraftKey } from '@/lib/formDraft';
import { AwayOnDates } from '@/app/components/event/AlsoThatDay';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence, useIsPresent } from 'motion/react';
import {
  X,
  Check,
  Sparkles,
  MapPin,
  ArrowUpRight,
  Trash2,
  AlertCircle,
} from '@/app/components/icons';
import { SkeletonRows } from '@/app/components/ui/EmptyState';
import { RemindWaiting } from '@/app/components/event/RemindWaiting';
import { useRemind } from '@/app/hooks/useRemind';
import { IconButton, PillButton, PillField, STEP_PADS, StepPad, Tag } from '@/app/components/bw';
import { SheetTitle } from '@/app/components/bw/SheetTitle';
import { cn } from '@/app/components/ui/utils';
import { RailSheet } from '@/lib/railActions';
import {
  getRehearsalPoll,
  pollAnsweredCount,
  finalizePollIntoRehearsal,
  sayLockedIn,
  POLL_CLOSED,
  deletePoll,
  declineProposal,
  cleanNotesWithoutDays,
  isPollVotingClosed,
  type RehearsalPoll,
} from '@/lib/services/rehearsalPolls';
import { keptRead } from '@/lib/offline/keptCopy';
import { notifyProposalDeclined } from '@/lib/services/pollNotices';
import { proposalLastDay } from '@/lib/proposalExpiry';
import { ProposalDeclinePanel } from './ProposalDeclinePanel';
import { todayLocal } from '@/lib/dates';
import { isPollGone } from '@/lib/pollAsks';
import { isPollDatePassed, isPollOver, pollDatesLeft } from '@/lib/pollDates';
import type { Notification } from '@/lib/services/notifications';
import { PollDetails } from './PollDetails';
import { PollSubAnswers } from './PollSubAnswers';
import { canDeletePoll, canVoteInPoll, canWithdrawProposal } from '@/lib/pollPermissions';
import { haptic } from '@/lib/haptics';
import { useOptimisticPollVotes } from '@/app/hooks/useOptimisticPollVotes';
import { ErrorState } from '@/app/components/ui/ErrorState';
import { FindADateMode } from '@/app/components/duo';
import { personName } from '@/lib/personName';
import { useSheetDrag } from '@/app/components/bw/useSheetDrag';
import { useSystemBack } from '@/lib/backStack';
import { useFocusTrap } from '@/lib/focusTrap';
import { useT, dateName, formatList, shortWeekday } from '@/lib/i18n';
import { clockLabel, clockRange } from '@/lib/clock';
import { userMessage } from '@/lib/userError';
import type { AppToast } from '@/lib/appToast';

interface RehearsalPollVoteSheetProps {
  notification?: Notification | null;
  pollId?: string;
  currentUserId: string;
  /** Admin of the active band: only a fallback until the poll's own band is known. */
  isAdmin: boolean;
  /**
   * Case 217: the viewer's role in the POLL's band (they may be admin in one band and a member
   * in another). When given, it decides Lock in / Delete once the poll is loaded.
   */
  isAdminOfBand?: (bandId: string) => boolean;
  onClose: () => void;
  onPollUpdated?: () => void;
  /**
   * The poll as the server has it, each time it is read (after a saved vote too); null: gone, or
   * just dealt with (locked in, declined, deleted). What it still asks is decided there (pollAsks.ts).
   */
  onPollRead?: (pollId: string, poll: RehearsalPoll | null) => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info', action?: AppToast['action']) => void;
  /** The rehearsal just locked in: where what was not saved is tried again. */
  onOpenRehearsal?: (eventId: string) => void;
  onOpenAdminWizard?: (proposal: RehearsalPoll) => void;
}

export const RehearsalPollVoteSheet: React.FC<RehearsalPollVoteSheetProps> = ({
  notification,
  pollId,
  currentUserId,
  isAdmin: isAdminOfActive,
  isAdminOfBand,
  onClose,
  onPollUpdated,
  onPollRead,
  onShowToast,
  onOpenRehearsal,
  onOpenAdminWizard,
}) => {
  const t = useT();
  const drag = useSheetDrag(onClose);
  // Android Back and Escape close this sheet, not the screen beneath.
  useSystemBack(true, onClose);
  // Its own focus trap: opened from the inbox or the urgent pop-up (which
  // close as it opens), it takes the focus over, and gives it back to what
  // opened them (the bell) when it closes.
  const sheetRef = React.useRef<HTMLDivElement | null>(null);
  useFocusTrap(sheetRef, true);
  const [fetchedPoll, setPoll] = useState<RehearsalPoll | null>(null);
  const [loading, setLoading] = useState(true);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [showLocationInput, setShowLocationInput] = useState<string | null>(null);
  // Never a made-up place (UX review Dec 15): the poll's own, or empty (saved as TBD).
  const [finalLocation, setFinalLocation] = useState('');
  // The place set in the poll (097) is the default for the lock-in.
  const pollLocation = fetchedPoll?.location?.trim();
  useEffect(() => {
    if (pollLocation) setFinalLocation(pollLocation);
  }, [pollLocation]);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Case 217: what I may do here is decided by my role in the poll's band, never the active one.
  const pollBand = fetchedPoll?.band_id || ((notification?.data as { band_id?: string } | undefined)?.band_id) || notification?.band_id || null;
  const isAdmin = pollBand && isAdminOfBand ? isAdminOfBand(pollBand) : isAdminOfActive;
  // Cases 273 / 274: a write that failed says what is safe and offers Try again (no raw error text).
  const [failure, setFailure] = useState<'none' | 'delete' | null>(null);
  // The message is at the top of the sheet: on a phone on its side it was scrolled out of view (274).
  const failureRef = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (failure) failureRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [failure]);
  // "None work": stored since migration 102 (rehearsal_poll_unavailable);
  // before it, only the votes are cleared and the answer lasts this session.
  const [declinedAll, setDeclinedAll] = useState(false);
  // Laptop pose: this sheet itself, instead of "Find a date" over it.
  const [detailsOpen, setDetailsOpen] = useState(false);

  const effectivePollId = useMemo(() => {
    return pollId || (notification?.data as any)?.poll_id || '';
  }, [pollId, notification]);

  const onPollReadRef = React.useRef(onPollRead);
  onPollReadRef.current = onPollRead;
  // Fetch poll data
  // `silent`: a refresh after a vote, without the loading state in between.
  const freshFor = React.useRef<string | null>(null);
  const loadPoll = useCallback(async (opts?: { silent?: boolean }) => {
    if (!effectivePollId) {
      setLoading(false);
      return;
    }
    const silent = opts?.silent === true;
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    // With no signal, the copy kept on this device: a vote on it waits here (useOptimisticPollVotes).
    const { data, error, savedAt } = await keptRead(`poll:${effectivePollId}`, null, () => getRehearsalPoll(effectivePollId, currentUserId), () => freshFor.current === effectivePollId);
    if (data && !savedAt) freshFor.current = effectivePollId;
    if (data) {
      setPoll(data);
    } else if (!silent && error && !isPollGone(error)) {
      // Dec 20 feedback 316: in words, never the server's own text.
      setLoadError(userMessage(error, t('Couldn’t load the poll')));
    }
    if ((data && !savedAt) || (!data && !error) || isPollGone(error)) onPollReadRef.current?.(effectivePollId, data);
    if (!silent) setLoading(false);
  }, [effectivePollId, currentUserId, t]);

  useEffect(() => {
    loadPoll();
  }, [loadPoll]);

  // Closed (unmounted, or on its way out) before a write's reply: a failure is said as a message,
  // there being no sheet left to show it on (274, 273).
  const present = useIsPresent();
  const presentRef = React.useRef(present);
  presentRef.current = present;
  const unmountedRef = React.useRef(false);
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  /** "None work" tapped and not saved yet. */
  const noneSentRef = React.useRef(false);
  // Taps show at once; the writes follow, and a failure undoes them.
  const { poll, toggleVote, markNoneWork, waiting } = useOptimisticPollVotes(fetchedPoll, currentUserId, {
    onKept: () => {
      noneSentRef.current = false;
    },
    onSent: () => {
      onPollUpdated?.();
      void loadPoll({ silent: true });
    },
    onSaved: () => {
      // Said once it is saved, never before (274): a failure showed "Marked" and "Not sent" together.
      if (noneSentRef.current) onShowToast?.(t('Marked unavailable for all dates.'), 'info');
      noneSentRef.current = false;
      onPollUpdated?.();
      void loadPoll({ silent: true });
    },
    onFailed: (step) => {
      noneSentRef.current = false;
      setDeclinedAll(!!fetchedPollRef.current?.declined_all);
      // "None work" not saved: the votes are as they were (274), said here with Try again.
      if (step.kind === 'none') {
        setFailure('none');
        if (unmountedRef.current || !presentRef.current) onShowToast?.(t('Not sent. Your votes are still here.'), 'error');
      } else onShowToast?.(t('Failed to update vote. Please try again.'), 'error');
      void loadPoll({ silent: true });
    },
  });
  const fetchedPollRef = React.useRef(fetchedPoll);
  fetchedPollRef.current = fetchedPoll;

  const waitingLine = waiting ? (
    <p role="status" className="bw-body-sm text-muted-foreground">
      {t('Saved on this device, sent when you’re back online.')}
    </p>
  ) : null;

  // The stored "None work" answer (102).
  const storedDeclinedAll = !!poll?.declined_all;
  useEffect(() => {
    if (storedDeclinedAll) setDeclinedAll(true);
  }, [storedDeclinedAll]);

  // After the vote-by deadline (117) the database refuses votes.
  const over = !!poll && poll.status === 'polling' && isPollOver(poll);
  const votingClosed = over || (!!poll && poll.status === 'polling' && isPollVotingClosed(poll));

  // Handle vote toggle: shown at once, never blocked by the write before it.
  const handleToggleVote = (optionId: string) => {
    if (!poll || votingClosed || !canVoteInPoll(poll, currentUserId)) return;
    haptic.selection();
    if (!poll.options?.find((o) => o.id === optionId)?.has_voted) setDeclinedAll(false);
    noneSentRef.current = false;
    toggleVote(optionId);
  };

  // Handle "None of these work for me"
  const handleNoneWork = () => {
    if (!poll || votingClosed || !canVoteInPoll(poll, currentUserId)) return;
    haptic.selection();
    setFailure(null);
    setDeclinedAll(true);
    noneSentRef.current = true;
    markNoneWork();
  };

  // Admin finalize option into confirmed rehearsal
  // The last date's place and Confirm opened below the sheet's edge.
  const showLockIn = useCallback((box: HTMLDivElement | null) => box?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), []);

  const handleFinalize = async (optionId: string) => {
    if (!poll) return;
    // The sheet was open since yesterday: the day picked is gone.
    if (poll.options?.some((o) => o.id === optionId && isPollDatePassed(o))) {
      setShowLocationInput(null);
      onShowToast?.(t('This date has passed.'), 'error');
      return;
    }
    setIsFinalizing(true);

    const { data, error, unsent, unsaved } = await finalizePollIntoRehearsal({
      pollId: poll.id,
      winningOptionId: optionId,
      bandId: poll.band_id,
      location: finalLocation.trim(),
      notes: poll.notes || undefined,
      adminId: currentUserId,
    });

    setIsFinalizing(false);

    if (error) {
      // Locked in meanwhile (another admin or device): say so and refresh.
      const closed = (error as { code?: string }).code === POLL_CLOSED;
      // In words, never the server's own text (Dec 20 feedback 316).
      onShowToast?.(closed ? error.message : userMessage(error, t('Failed to finalize rehearsal. Please try again.')), 'error');
      if (closed) {
        onPollUpdated?.();
        void loadPoll({ silent: true });
      }
    } else {
      // 119: what was not saved (the songs, the poll's link) is said, never "confirmed!" alone;
      // saved but nobody told: Send it again (Dec 20 feedback 272).
      sayLockedIn({ unsaved, unsent }, t('Rehearsal scheduled and confirmed!'), onShowToast, data?.id && onOpenRehearsal ? () => onOpenRehearsal(String(data.id)) : undefined);
      onPollReadRef.current?.(poll.id, null); // Nothing left to answer.
      onPollUpdated?.();
      onClose();
    }
  };

  // Permanently delete poll
  const handleDeletePoll = async () => {
    if (!poll) return;
    setIsDeleting(true);
    setFailure(null);
    const { error } = await deletePoll(poll.id);
    setIsDeleting(false);
    setShowDeleteConfirm(false);

    if (error) {
      // 273: one request, all or nothing: the poll, its dates and votes are as they were.
      setFailure('delete');
      if (unmountedRef.current || !presentRef.current) onShowToast?.(t('Not deleted. Votes are safe.'), 'error');
      void loadPoll({ silent: true });
    } else {
      onShowToast?.(t('Rehearsal poll deleted.'), 'info');
      onPollReadRef.current?.(poll.id, null); // Nothing left to answer.
      onPollUpdated?.();
      onClose();
    }
  };

  const isProposed = poll?.status === 'proposed';
  const isConfirmed = poll?.status === 'confirmed';
  // What the database allows (073, 098): only invitees vote; a member deletes
  // (withdraws) their poll only while it is still a proposal.
  const canVote = !!poll && canVoteInPoll(poll, currentUserId);
  const canDelete = !!poll && canDeletePoll(poll, currentUserId, isAdmin);
  const canWithdraw = !!poll && !isAdmin && canWithdrawProposal(poll, currentUserId);
  const [showWithdrawConfirm, setShowWithdrawConfirm] = useState(false);
  const handleWithdraw = async () => {
    if (!poll) return;
    setIsDeleting(true);
    const { error } = await deletePoll(poll.id);
    setIsDeleting(false);
    setShowWithdrawConfirm(false);
    if (error) {
      onShowToast?.(t('Could not withdraw the proposal. Try again.'), 'error');
      return;
    }
    onShowToast?.(t('Proposal withdrawn.'), 'info');
    onPollReadRef.current?.(poll.id, null); // Nothing left to answer.
    onPollUpdated?.();
    onClose();
  };

  // Admin: decline the proposal; the member is told (inbox + push).
  const [showDeclineConfirm, setShowDeclineConfirm] = useState(false);
  const [isDeclining, setIsDeclining] = useState(false);
  const handleDecline = async (reason: string) => {
    if (!poll) return;
    setIsDeclining(true);
    const { declined, error } = await declineProposal(poll.id);
    setIsDeclining(false);
    if (error) {
      onShowToast?.(t('Could not decline the proposal. Try again.'), 'error');
      return;
    }
    if (declined) {
      clearFormDraft(formDraftKey('decline-reason', currentUserId, poll.id));
      onShowToast?.(t('Proposal declined.'), 'info');
      void notifyProposalDeclined(poll, currentUserId, reason);
    } else {
      onShowToast?.(t('This proposal is no longer pending.'), 'info');
    }
    // No longer pending: another admin may have published it, and then my vote is still asked for.
    if (declined) onPollReadRef.current?.(poll.id, null);
    else void loadPoll({ silent: true });
    onPollUpdated?.();
    onClose();
  };
  const proposalOpenUntil = poll && isProposed ? proposalLastDay(poll.created_at, poll.preferred_days) : null;

  const today = todayLocal();
  // Vote analytics: the dates that can still be locked in.
  const datesLeft = useMemo(() => pollDatesLeft(poll?.options, today), [poll?.options, today]);
  const maxVotes = useMemo(() => {
    return Math.max(0, ...datesLeft.map((o) => o.vote_count || 0));
  }, [datesLeft]);

  const hasUserVotedAny = useMemo(() => {
    if (!poll?.options) return false;
    return poll.options.some((o) => o.has_voted);
  }, [poll?.options]);

  // Voted for a date or answered "None work" (102).
  const answeredCount = useMemo(() => (poll ? pollAnsweredCount(poll) : 0), [poll]);
  const noneWorkNames = useMemo(
    () => (poll?.unavailable || []).map((u) => personName(u.profile, t('Band member'))),
    [poll?.unavailable, t],
  );

  const totalMembers = poll?.total_members_count || 1;
  // Who hasn't voted is asked again from here (350).
  const remind = useRemind('poll', poll?.id, isAdmin && poll?.status === 'polling' && !votingClosed, String(answeredCount));
  /** The first day most people can: said when another one is about to be locked in. */
  const better = maxVotes > 0 ? datesLeft.find((o) => (o.vote_count || 0) === maxVotes) : undefined;
  const dayName = (iso: string) => dateName(new Date(`${iso}T12:00:00`), { weekday: 'short', month: 'short', day: 'numeric' });

  // rehearsal_polls.vote_by (migration 058); absent on older databases.
  const voteByLabel = useMemo(() => {
    const raw = (poll as (RehearsalPoll & { vote_by?: string | null }) | null)?.vote_by;
    if (!raw) return null;
    const d = new Date(String(raw).slice(0, 10) + 'T12:00:00');
    if (isNaN(d.getTime())) return null;
    const day = dateName(d, { weekday: 'short', day: 'numeric', month: 'short' });
    // vote_by_time (098): "Fri 11 Dec, 18:00".
    const time = clockLabel((poll as RehearsalPoll).vote_by_time);
    return time ? `${day}, ${time}` : day;
  }, [poll]);

  const overline = !poll
    ? t('Rehearsal poll')
    : isProposed
      ? t('Rehearsal proposal')
      : isConfirmed
        ? t('Rehearsal · Confirmed')
        : over
          ? t('Rehearsal poll')
          : t('Rehearsal poll · Active');

  const initialsOf = (name?: string | null) =>
    name
      ? name
          .split(' ')
          .map((n) => n[0])
          .join('')
          .slice(0, 2)
          .toUpperCase()
      : 'MB';

  const isActivePoll = !loading && !!poll && !isProposed && !isConfirmed;
  const anyVotes = !!poll?.options?.some((o) => (o.vote_count || 0) > 0);

  return (
    <>
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
        className="bw-rail-sheet fixed inset-0 z-[184] bg-black/60"
        onClick={onClose}
      />

      {/* Figma "Rehearsal / Poll vote sheet": sheet + Sheet Header */}
      <motion.div
        ref={sheetRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="poll-vote-title"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'tween', duration: 0.35, ease: [0.32, 0.72, 0, 1] }}
        data-state="open"
        // iPhone Duo open: a rehearsal detail on the trailing page moves to the
        // leading page while you vote (Figma "Open · Event detail / Rehearsal |
        // Rehearsal / Poll vote sheet").
        className="bw-rail-sheet bw-sheet-card bw-picker outline-none fixed bottom-0 left-0 right-0 z-[185] bw-sheet-page bg-background text-foreground rounded-t-[32px] max-h-[88vh] flex flex-col sm:max-w-lg sm:mx-auto sm:bottom-6 sm:rounded-[32px] sm:max-h-[82vh]"
        {...drag.sheet}
      >
        {/* Sheet Header */}
        <div className="shrink-0 px-5 pt-3 pb-2 flex flex-col gap-3" {...drag.handle}>
          <span className="bw-grabber mx-auto w-10 h-[5px] rounded-full bg-muted-foreground/55" />
          <div className="flex items-start gap-3">
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <p className="bw-label-sm text-muted-foreground">{overline}</p>
              <SheetTitle id="poll-vote-title">{poll?.title || notification?.title || t('Rehearsal availability')}</SheetTitle>
            </div>
            <RailSheet onClose={onClose} />
            <IconButton label={t('Close')} icon={<X />} size="sm" onClick={onClose} />
          </div>
        </div>

        <div
          className="flex-1 min-h-0 overflow-y-auto px-5 pt-3 pb-4"
          style={isActivePoll ? undefined : { paddingBottom: 'calc(var(--safe-bottom) + 24px)' }}
        >
          {loading ? (
            <SkeletonRows lead="date" count={3} label={t('Loading poll details…')} />
          ) : !poll && loadError ? (
            <ErrorState
              className="py-6 px-0"
              title={t("Couldn't load this poll")}
              body={loadError}
              onRetry={loadPoll}
              onBack={onClose}
            />
          ) : !poll ? (
            <div className="flex flex-col gap-4">
              <p className="bw-body-md text-muted-foreground">
                {t('This rehearsal poll or proposal could not be found or has expired.')}
              </p>
              <PillButton variant="outline" onClick={onClose}>
                {t('Close')}
              </PillButton>
            </div>
          ) : isProposed ? (
            /* PROPOSAL VIEW */
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-3 p-4 rounded-[16px] bg-card">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <p className="bw-body-sm text-muted-foreground">
                    {t('Proposed by')}{' '}
                    <span className="text-foreground font-semibold">
                      {personName(poll.creator_profile, t('Band member'))}
                    </span>
                  </p>
                </div>

                {poll.preferred_days && poll.preferred_days.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="bw-label-sm text-muted-foreground mr-1">{t('Preferred days')}</span>
                    {poll.preferred_days.map((day) => (
                      <Tag key={day} variant="outline">
                        {shortWeekday(day)}
                      </Tag>
                    ))}
                  </div>
                )}

                {cleanNotesWithoutDays(poll.notes) && (
                  <p className="bw-body-md text-muted-foreground [overflow-wrap:anywhere]"><LinkedText text={cleanNotesWithoutDays(poll.notes)} /></p>
                )}

                {proposalOpenUntil && (
                  <p className="bw-body-sm text-muted-foreground">
                    {t('Open until {date}', {
                      date: dateName(new Date(proposalOpenUntil + 'T12:00:00'), { weekday: 'short', day: 'numeric', month: 'short' }),
                    })}
                  </p>
                )}
              </div>

              {isAdmin ? (
                <>
                  <PillButton spoken={t('Build poll from proposal')}
                    onClick={() => onOpenAdminWizard?.(poll)}
                    icon={<ArrowUpRight className="w-5 h-5" />}
                  >
                    {t('Build poll')}
                  </PillButton>
                  {!showDeclineConfirm ? (
                    <PillButton variant="outline" onClick={() => setShowDeclineConfirm(true)}>
                      {t('Decline')}
                    </PillButton>
                  ) : (
                    <ProposalDeclinePanel
                      id="proposal-decline-title"
                      proposalId={poll.id}
                      userId={currentUserId}
                      name={personName(poll.creator_profile, t('Band member'))}
                      busy={isDeclining}
                      onCancel={() => setShowDeclineConfirm(false)}
                      onConfirm={handleDecline}
                    />
                  )}
                </>
              ) : (
                <p className="bw-body-sm text-muted-foreground">
                  {t('This proposal is waiting for the band admin to turn it into an availability poll.')}
                </p>
              )}
              {canWithdraw &&
                (!showWithdrawConfirm ? (
                  <PillButton variant="outline" onClick={() => setShowWithdrawConfirm(true)}>
                    {t('Withdraw')}
                  </PillButton>
                ) : (
                  <div
                    role="alertdialog"
                    aria-labelledby="proposal-withdraw-title"
                    className="flex flex-col gap-3 p-4 rounded-[16px] border-2 border-destructive"
                  >
                    <div className="flex flex-col gap-1">
                      <span id="proposal-withdraw-title" className="bw-h3 text-destructive">
                        {t('Withdraw your proposal?')}
                      </span>
                      <p className="bw-body-sm text-muted-foreground">{t('The admins will no longer see it.')}</p>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <PillButton variant="ghost" size="sm" fullWidth={false} disabled={isDeleting} onClick={() => setShowWithdrawConfirm(false)}>
                        {t('Cancel')}
                      </PillButton>
                      <PillButton size="sm" fullWidth={false} loading={isDeleting} className="bg-destructive-solid text-white" onClick={handleWithdraw}>
                        {t('Withdraw')}
                      </PillButton>
                    </div>
                  </div>
                ))}
            </div>
          ) : isConfirmed ? (
            /* CONFIRMED VIEW */
            <div className="flex flex-col gap-4">
              <div className="flex flex-col items-start gap-3 p-4 rounded-[16px] bg-card">
                <span className="w-12 h-12 rounded-full bg-accent text-accent-foreground flex items-center justify-center">
                  <Check className="w-6 h-6" />
                </span>
                <h3 className="bw-h2">{t('Rehearsal confirmed')}</h3>
                <p className="bw-body-sm text-muted-foreground">
                  {t('This poll has been finalized into a confirmed rehearsal on your band calendar.')}
                </p>
              </div>
              <PillButton onClick={onClose}>{t('Close')}</PillButton>
            </div>
          ) : (
            /* ACTIVE AVAILABILITY POLL OPTIONS */
            <div className="flex flex-col gap-4">
              {failure && (
                <div ref={failureRef} role="alert" data-testid="poll-write-failed" className="flex flex-col gap-3 p-4 rounded-[16px] border-2 border-destructive">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-destructive shrink-0" aria-hidden />
                    <p className="bw-body-md">
                      {failure === 'none' ? t('Not sent. Your votes are still here.') : t('Not deleted. Votes are safe.')}
                    </p>
                  </div>
                  <PillButton
                    size="sm"
                    fullWidth={false}
                    className="self-start"
                    loading={failure === 'delete' && isDeleting}
                    onClick={() => (failure === 'none' ? handleNoneWork() : void handleDeletePoll())}
                  >
                    {t('Try again')}
                  </PillButton>
                </div>
              )}
              {/* Status & Summary */}
              <div className="flex items-center gap-2 flex-wrap">
                {/* What happened here, to read: no lime (that is for the button). "Active" is already above the name. */}
                {(votingClosed || hasUserVotedAny || declinedAll) && (
                  <Tag variant="outline" className="border-foreground/40">{votingClosed ? t('Voting closed') : declinedAll ? t('None of these dates') : t('You answered')}</Tag>
                )}
                <span className="bw-body-sm text-muted-foreground">
                  {voteByLabel ? `${t('Vote by {date}', { date: voteByLabel })} · ` : ''}
                  {t('{answered} of {total} answered', { answered: answeredCount, total: totalMembers })}
                </span>
              </div>

              {waitingLine}

              {poll.notes && <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]"><LinkedText text={poll.notes} /></p>}

              <PollDetails poll={{ ...poll, total_members_count: totalMembers }} className="text-muted-foreground" />

              <p className="bw-label-sm">
                {over ? t('All the dates have passed') : votingClosed ? t('Voting has closed. An admin will lock in a date.') : canVote ? t('Select the dates that work for you') : t("You're not on this poll's invite list, so you can't vote.")}
              </p>

              {/* Candidate pads */}
              {poll.options && poll.options.length > 0 ? (
                <div className={STEP_PADS}>
                  {poll.options.map((option) => {
                    const d = new Date(option.proposed_date + 'T12:00:00');
                    const count = option.vote_count || 0;
                    const slots = Math.min(Math.max(totalMembers, count, 1), 8);
                    return (
                      // The same pads as on Home and in the Inbox.
                      <StepPad
                        key={option.id}
                        onCard
                        selected={!!option.has_voted}
                        passed={isPollDatePassed(option)}
                        disabled={!canVote || votingClosed}
                        day={dateName(d, { weekday: 'short' }).toUpperCase()}
                        date={d.getDate()}
                        time={clockRange(option.start_time, option.end_time)}
                        votes={Array.from({ length: slots }, (_, i) => i < count)}
                        onClick={() => handleToggleVote(option.id)}
                      />
                    );
                  })}
                </div>
              ) : (
                <p className="bw-body-sm text-muted-foreground">
                  {t('No candidate time slots have been added to this poll yet.')}
                </p>
              )}

              {canVote && !votingClosed && <AwayOnDates dates={datesLeft.map((o) => o.proposed_date)} />}

              {/* Responses (+ admin lock-in) */}
              {poll.options && poll.options.length > 0 && (isAdmin || anyVotes) && (
                <section className="flex flex-col gap-2 pt-2">
                  <h3 className="bw-label-sm text-muted-foreground">
                    {isAdmin && !over ? t('Responses · Lock in a date') : t('Responses')}
                  </h3>
                  <RemindWaiting remind={remind} className="pb-2" />
                  {isAdmin && noneWorkNames.length > 0 && (
                    <p className="bw-body-sm text-muted-foreground">
                      {t('No date works for {names}', { names: formatList(noneWorkNames) })}
                    </p>
                  )}
                  {poll.options.map((option) => {
                    const passed = isPollDatePassed(option);
                    const isWinning = !passed && maxVotes > 0 && (option.vote_count || 0) === maxVotes;
                    const isSelectingLocation = !passed && showLocationInput === option.id;
                    if (!isAdmin && !(option.votes && option.votes.length > 0)) return null;

                    return (
                      <div key={option.id} className="flex flex-col gap-3 p-4 rounded-[16px] bg-card">
                        <div className="flex items-center gap-3">
                          <div className="flex-1 min-w-0 flex flex-col gap-1">
                            <span className="flex items-center gap-2 flex-wrap">
                              <span className="bw-body-lg">
                                {dayName(option.proposed_date)}
                              </span>
                              {isWinning && <Tag variant="outline" className="border-foreground/40">{t('Top pick')}</Tag>}
                            </span>
                            <span className="bw-body-sm text-muted-foreground">
                              {clockRange(option.start_time, option.end_time)} · {t('{count}/{total} available', { count: option.vote_count || 0, total: totalMembers })}
                            </span>
                            {passed && !over && <span className="bw-body-sm text-muted-foreground">{t('This date has passed')}</span>}
                          </div>
                          {isAdmin && !passed && (
                            <PillButton
                              size="sm"
                              fullWidth={false}
                              variant={isWinning && !showLocationInput ? 'primary' : 'outline'}
                              aria-expanded={isSelectingLocation}
                              onClick={() => setShowLocationInput(isSelectingLocation ? null : option.id)}
                            >
                              {t('Lock in')}
                            </PillButton>
                          )}
                        </div>

                        {/* Voters */}
                        {option.votes && option.votes.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {option.votes.map((v) => (
                              <span
                                key={v.id}
                                title={personName(v.profile)}
                                className="w-7 h-7 rounded-full border border-foreground/40 bw-label-xs flex items-center justify-center shrink-0 overflow-hidden"
                              >
                                {v.profile?.avatar_url ? (
                                  <img src={v.profile.avatar_url} alt={v.profile?.full_name || t('Voter')} className="w-full h-full object-cover" />
                                ) : (
                                  initialsOf(v.profile?.full_name)
                                )}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Admin location prompt */}
                        {isAdmin && isSelectingLocation && (
                          <motion.div
                            ref={showLockIn}
                            initial={{ opacity: 0, y: -5 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="flex flex-col gap-3 scroll-mb-4"
                          >
                            <PillField
                              label={t('Rehearsal location')}
                              icon={<MapPin className="w-5 h-5" />}
                              value={finalLocation}
                              onChange={(e) => setFinalLocation(e.target.value)}
                              placeholder={t('Location / practice studio')}
                            />
                            {/* Another day has more votes: said before Confirm, which stays as it is. */}
                            {better && !isWinning && (
                              <p className="bw-body-md" data-testid="better-day">
                                {t('{date} works for more people: {count} of {total}', {
                                  date: dayName(better.proposed_date),
                                  count: better.vote_count || 0,
                                  total: totalMembers,
                                })}
                              </p>
                            )}
                            <PillButton
                              size="md"
                              loading={isFinalizing}
                              icon={<Check className="w-4 h-4" />}
                              onClick={() => handleFinalize(option.id)}
                            >
                              {t('Confirm rehearsal')}
                            </PillButton>
                            {totalMembers > 1 && (
                              <p className="bw-body-sm text-muted-foreground">
                                {totalMembers - 1 === 1
                                  ? t('1 invited member gets the rehearsal in their calendar.')
                                  : t('{count} invited members get the rehearsal in their calendar.', { count: totalMembers - 1 })}
                              </p>
                            )}
                          </motion.div>
                        )}
                      </div>
                    );
                  })}
                </section>
              )}

              <PollSubAnswers pollId={poll.id} options={poll.options || []} />

              {/* Admin, or the creator of a proposal: delete poll with confirmation */}
              {canDelete && (
                !showDeleteConfirm ? (
                  <PillButton
                    variant="danger"
                    size="sm"
                    fullWidth={false}
                    className="self-start -ml-3"
                    icon={<Trash2 className="w-4 h-4" />}
                    onClick={() => setShowDeleteConfirm(true)}
                  >
                    {t('Delete poll')}
                  </PillButton>
                ) : (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    role="alertdialog"
                    aria-labelledby="poll-delete-title"
                    className="flex flex-col gap-3 p-4 rounded-[16px] border-2 border-destructive"
                  >
                    <div className="flex items-start gap-3">
                      <AlertCircle className="w-5 h-5 text-destructive shrink-0" />
                      <div className="flex flex-col gap-1">
                        <span id="poll-delete-title" className="bw-h3 text-destructive">
                          {t('Delete rehearsal poll?')}
                        </span>
                        <p className="bw-body-sm text-muted-foreground">
                          {t('All proposed dates and member votes will be permanently deleted. This cannot be undone.')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <PillButton
                        variant="ghost"
                        size="sm"
                        fullWidth={false}
                        disabled={isDeleting}
                        onClick={() => setShowDeleteConfirm(false)}
                      >
                        {t('Cancel')}
                      </PillButton>
                      <PillButton
                        size="sm"
                        fullWidth={false}
                        loading={isDeleting}
                        icon={<Trash2 className="w-4 h-4" />}
                        className="bg-destructive-solid text-white"
                        onClick={handleDeletePoll}
                      >
                        {isDeleting ? t('Deleting…') : t('Delete poll')}
                      </PillButton>
                    </div>
                  </motion.div>
                )
              )}
            </div>
          )}
        </div>

        {/* Footer (active poll) */}
        {isActivePoll && (
          <div
            // One under the other when two long names don't fit (German at 360 px ran past the edge).
            className="shrink-0 px-5 pt-2 flex flex-wrap gap-3"
            style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
          >
            {canVote && (
              <PillButton
                variant="outline"
                fullWidth={false}
                disabled={votingClosed}
                aria-pressed={declinedAll}
                className={cn('grow', declinedAll && 'bg-foreground/10')}
                onClick={handleNoneWork}
              >
                {t('None of these dates')}
              </PillButton>
            )}
            {/* One lime: with votes in, the admin's step is to lock in the day (Confirm once one is open). */}
            <PillButton variant={isAdmin && maxVotes > 0 ? 'outline' : 'primary'} fullWidth={false} className="grow" icon={<Check className="w-[18px] h-[18px]" />} onClick={onClose}>
              {t('Done')}
            </PillButton>
          </div>
        )}
      </motion.div>

      {/* Laptop pose (Figma "Duo · 11"): members × days on the Display, your
          day pads and Lock / Done on the Deck. Renders nothing otherwise. */}
      {(loading || isActivePoll) && !detailsOpen && (
        <FindADateMode
          poll={isActivePoll ? poll : null}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          loading={loading}
          canVote={canVote}
          onToggleVote={handleToggleVote}
          onLock={isAdmin ? handleFinalize : undefined}
          locking={isFinalizing}
          onDone={onClose}
          onDetails={() => setDetailsOpen(true)}
          onClose={onClose}
          onNoneWork={handleNoneWork}
          noneWorkOn={declinedAll}
          notice={
            failure ? (
              <div role="alert" data-testid="poll-write-failed" className="flex flex-col gap-2 p-3 rounded-[16px] border-2 border-destructive">
                <p className="bw-body-md">{failure === 'none' ? t('Not sent. Your votes are still here.') : t('Not deleted. Votes are safe.')}</p>
                <button
                  type="button"
                  className="self-start min-h-11 px-4 rounded-full border-[1.5px] border-foreground bw-button-sm cursor-pointer"
                  onClick={() => (failure === 'none' ? handleNoneWork() : void handleDeletePoll())}
                >
                  {t('Try again')}
                </button>
              </div>
            ) : waitingLine
          }
        />
      )}
    </>
  );
};
