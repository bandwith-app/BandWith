import React, { useState, useEffect } from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { Clock, Mail, Send } from '@/app/components/icons';
import { PillButton, PillField, Selector, Tag, Card, FormError } from '@/app/components/bw';
import { BwSheet } from '@/app/components/bw/Screen';
import { SkeletonRows } from '@/app/components/ui/EmptyState';
import {
  checkMemberProposalEligibility,
  createMemberRehearsalProposal,
  type ProposalEligibility,
  type UnsentNotices,
} from '@/lib/services/rehearsalPolls';
import { dateName, useT, shortWeekday } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import { ActionError } from '@/app/components/bw/SaveStatus';

const DAYS_OF_WEEK = [
  { key: 'Mon', label: 'Mon' },
  { key: 'Tue', label: 'Tue' },
  { key: 'Wed', label: 'Wed' },
  { key: 'Thu', label: 'Thu' },
  { key: 'Fri', label: 'Fri' },
  { key: 'Sat', label: 'Sat' },
  { key: 'Sun', label: 'Sun' },
];

interface ProposeRehearsalModalProps {
  isOpen: boolean;
  onClose: () => void;
  bandId: string;
  bandName?: string;
  userId: string;
  onSuccess?: () => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
  /** Opened from a day of the calendar (YYYY-MM-DD): its weekday starts picked (Dec 20 feedback 83). */
  initialDay?: string | null;
}

export const ProposeRehearsalModal: React.FC<ProposeRehearsalModalProps> = ({
  isOpen,
  onClose,
  bandId,
  bandName,
  userId,
  onSuccess,
  onShowToast,
  initialDay,
}) => {
  const t = useT();
  const [loadingEligibility, setLoadingEligibility] = useState(true);
  const [eligibility, setEligibility] = useState<ProposalEligibility>({
    canPropose: true,
    nextAvailableDate: null,
  });

  const [title, setTitle] = useState('');
  const [selectedDays, setSelectedDays] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const isSubmittingRef = React.useRef(false);
  const [error, setError] = useState<string | null>(null);
  // Dec 20 feedback 272: the proposal is saved but the admin wasn't told.
  const [unsent, setUnsent] = useState<UnsentNotices | null>(null);
  const [resending, setResending] = useState(false);

  // Dec 20 feedback 107: X and Back ask before what was typed is lost.
  const dirty = isOpen && !unsent && (title.trim() !== '' || selectedDays.length > 0 || notes.trim() !== '');

  const sent = () => {
    onShowToast?.(t('Proposal sent to band admin.'), 'success');
    setTitle('');
    setSelectedDays([]);
    setNotes('');
    setUnsent(null);
    onSuccess?.();
    onClose();
  };

  const sendAgain = async () => {
    if (!unsent || resending) return;
    setResending(true);
    const ok = await unsent.retry().catch(() => false);
    setResending(false);
    if (ok) sent();
  };

  // Check eligibility on open
  useEffect(() => {
    if (!isOpen || !bandId || !userId) return;

    let mounted = true;
    setLoadingEligibility(true);
    setError(null);

    checkMemberProposalEligibility(bandId, userId)
      .then((res) => {
        if (mounted) {
          setEligibility(res);
          setLoadingEligibility(false);
        }
      })
      .catch((err) => {
        if (mounted) {
          console.error(err);
          setLoadingEligibility(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [isOpen, bandId, userId]);

  useEffect(() => {
    if (!isOpen || !initialDay || !/^\d{4}-\d{2}-\d{2}$/.test(initialDay)) return;
    const weekday = new Date(`${initialDay}T12:00:00`).getDay();
    setSelectedDays([DAYS_OF_WEEK[(weekday + 6) % 7].key]);
  }, [isOpen, initialDay]);

  const toggleDay = (dayKey: string) => {
    setSelectedDays((prev) =>
      prev.includes(dayKey) ? prev.filter((d) => d !== dayKey) : [...prev, dayKey]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || submitting) return;
    if (!title.trim()) {
      setError(t('Please provide a short reason or topic for the rehearsal.'));
      return;
    }

    isSubmittingRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const { error: submitErr, unsent: notTold } = await createMemberRehearsalProposal({
        bandId,
        userId,
        title: title.trim(),
        notes: notes.trim(),
        preferredDays: selectedDays,
      });

      if (submitErr) {
        // Dec 20 feedback 316: in words, never the server's own text.
        setError(userMessage(submitErr, t('Failed to submit proposal. Please try again.')));
        return;
      }
      // Saved, nobody told: never "Proposal sent" (Dec 20 feedback 272).
      if (notTold) {
        setUnsent(notTold);
        // The proposal exists: the parent reads the list again.
        onSuccess?.();
        return;
      }

      sent();
    } finally {
      isSubmittingRef.current = false;
      setSubmitting(false);
    }
  };

  const asks = !loadingEligibility && eligibility.canPropose;

  return (
    <BwSheet
      open={isOpen}
      onClose={onClose}
      zIndex={120}
      tone="light"
      overline={bandName ? t('For {band}', { band: bandName }) : t('Member request')}
      title={t('Propose rehearsal')}
      leaveGuard={{ dirty, busy: submitting }}
      footer={
        asks ? (
          // Its error is right above the action (Dec 20 feedback 271).
          <div className="flex flex-col gap-3">
            {error && <FormError>{error}</FormError>}
            {unsent ? (
              <ActionError
                message={t('Proposal saved. The admin wasn’t told.')}
                action={{ label: t('Send it again'), onClick: () => void sendAgain() }}
                retrying={resending}
              />
            ) : (
              <BottomAction tells words={t('Send')} about={t('To the band’s admins')} spoken={t('Submit to admin')} type="submit" form="propose-rehearsal" loading={submitting} icon={<Send className="w-[18px] h-[18px]" />} />
            )}
          </div>
        ) : undefined
      }
    >
      {loadingEligibility ? (
        <SkeletonRows look="plain" count={3} label={t('Checking weekly proposal quota…')} />
      ) : !eligibility.canPropose ? (
        // LOCKED STATE: 1 per 7 days reached
        <div className="flex flex-col gap-4">
          <Card className="items-start gap-4">
            <span className="w-14 h-14 rounded-full bg-accent-rehearsal text-accent-rehearsal-foreground flex items-center justify-center">
              <Clock className="w-6 h-6" />
            </span>
            <div className="flex flex-col gap-2">
              <h2 className="bw-h1">{t('Weekly limit reached')}</h2>
              <p className="bw-body-md text-muted-foreground">
                {t('Band members can send one rehearsal proposal every 7 days, to keep band scheduling focused.')}
              </p>
            </div>
          </Card>

          {eligibility.nextAvailableDate && (
            <Card>
              <p className="bw-label-sm text-muted-foreground">{t('Next available proposal')}</p>
              <div className="flex items-center justify-between gap-3">
                <span className="bw-h3">
                  {dateName(eligibility.nextAvailableDate, {
                    weekday: 'long',
                    month: 'short',
                    day: 'numeric',
                  })}
                </span>
                {eligibility.daysRemaining != null && (
                  <Tag variant="rehearsal">
                    {eligibility.daysRemaining === 1 ? t('In {count} day', { count: eligibility.daysRemaining }) : t('In {count} days', { count: eligibility.daysRemaining })}
                  </Tag>
                )}
              </div>
            </Card>
          )}
        </div>
      ) : (
        // PROPOSAL FORM
        <form id="propose-rehearsal" onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Topic / Purpose */}
          <PillField
            label={t('Topic')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('e.g. Practice new setlist transitions')}
            maxLength={100}
            autoFocus
          />

          {/* Preferred Days of the Week */}
          <fieldset className="flex flex-col gap-2">
            <legend className="bw-label-sm text-muted-foreground mb-2">{t('Preferred days (optional)')}</legend>
            <div className="flex flex-wrap gap-x-1.5 gap-y-4">
              {DAYS_OF_WEEK.map((d) => (
                <Selector
                  key={d.key}
                  selected={selectedDays.includes(d.key)}
                  onClick={() => toggleDay(d.key)}
                  className="flex-1 min-w-fit justify-center px-1"
                >
                  {shortWeekday(d.key)}
                </Selector>
              ))}
            </div>
          </fieldset>

          {/* Optional Notes */}
          <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground transition-[border-color]">
            <span className="bw-label-sm text-muted-foreground">{t('Notes or songs (optional)')}</span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('e.g. The two new songs and the set endings')}
              className="w-full bg-transparent outline-none bw-body-lg text-foreground placeholder:text-muted-foreground/60 min-h-[72px] resize-none"
              maxLength={400}
            />
          </label>

          {/* Notice */}
          <div className="flex items-start gap-3 p-4 rounded-[16px] bg-card">
            <Mail className="w-5 h-5 shrink-0" />
            <p className="bw-body-sm">
              {t('Your proposal goes straight to the band admin. 1 proposal per week.')}
            </p>
          </div>
        </form>
      )}
    </BwSheet>
  );
};
