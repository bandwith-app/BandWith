import React from 'react';
import { motion, useIsPresent } from 'motion/react';
import { ArrowUpRight, X } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import type { Notification } from '@/lib/services/notifications';
import { springs } from '@/styles/motion';
import { useT } from '@/lib/i18n';
import { useFocusTrap } from '@/lib/focusTrap';
import { useSystemBack } from '@/lib/backStack';
import { formatDayShort } from '@/app/components/event/format';
import { parseLocalDate } from '@/lib/dates';
import { NoteText } from '@/app/components/ui/Accidentals';

/** UX audit B-15: "Urgent" only for an event within the next 7 days. */
export function isUrgentDate(date: unknown, now: Date = new Date()): boolean {
  if (typeof date !== 'string' || !date) return false;
  const d = parseLocalDate(date.slice(0, 10));
  if (isNaN(d.getTime())) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((d.getTime() - today.getTime()) / 86_400_000);
  return days >= 0 && days <= 7;
}

interface UrgentNotificationPopupProps {
  notification: Notification;
  /** The inviting band's name, for people in more than one band. */
  bandName?: string;
  onOpen: () => void;
  onDismiss: () => void;
}

export const UrgentNotificationPopup: React.FC<UrgentNotificationPopupProps> = ({
  notification,
  bandName,
  onOpen: open,
  onDismiss: dismiss,
}) => {
  const t = useT();
  // Leaving (a sheet or Stage opened, or it was answered): for its fade-out
  // the backdrop and card are still on top. Taps go through to what is below
  // and never dismiss or open the invitation by mistake.
  const present = useIsPresent();
  const onOpen = () => {
    if (present) open();
  };
  const onDismiss = () => {
    if (present) dismiss();
  };
  const leaving: React.CSSProperties | undefined = present ? undefined : { pointerEvents: 'none' };
  const data = (notification.data || {}) as Record<string, unknown>;
  const type = notification.type;
  const isRehearsalPoll = type === 'rehearsal_poll';
  const isRehearsalProposal = type === 'rehearsal_proposal';
  const isEventInvite = type === 'event_invite';

  const eventType = (data.event_type as string) || 'gig';
  const isRehearsalInvite = isEventInvite && eventType === 'rehearsal';

  const eyebrowLabel = isRehearsalPoll
    ? t('REHEARSAL POLL')
    : isRehearsalProposal
    ? t('REHEARSAL PROPOSAL')
    : isRehearsalInvite
    ? t('REHEARSAL INVITE')
    : t('GIG INVITATION');

  // UX audit B-15: the button opens the answer sheet, it doesn't answer.
  const actionLabel = isRehearsalPoll
    ? t('VOTE NOW')
    : isRehearsalProposal
    ? t('VIEW')
    : t('Answer');
  const urgent = isUrgentDate(data.event_date);

  const title = (data.event_title as string) || notification.title || t('New Urgent Action');

  const subtitle = isRehearsalPoll
    ? t('Select your available dates')
    : isRehearsalProposal
    ? t('New proposal needs poll setup')
    : [formatDayShort(data.event_date as string | undefined), data.venue as string | undefined].filter(Boolean).join(' · ') ||
      t('Answer when you can');

  // A modal alert dialog, above any open sheet: focus moves in, Tab stays in
  // it, and goes back to what had it when it goes. data-bw-urgent: #271's
  // useLayerOpen leaves it out, so the pop-up never waits for itself.
  // Its own Close is in it: the Duo rail's actions (the sheet's) stay out of
  // its Tab cycle, and Escape / Back close it, not the sheet beneath.
  // (While the user types or picks, AuthenticatedApp keeps it waiting.)
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const titleId = React.useId();
  useFocusTrap(cardRef, true, { rail: false });
  useSystemBack(true, onDismiss);

  return (
    <>
    {/* Figma: the screen behind the urgent card is dimmed; tapping it dismisses. */}
    <motion.div
      aria-hidden
      data-bw-urgent-backdrop=""
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onDismiss}
      className="bw-pane-dialog fixed inset-0 z-[182] bg-black/80"
      style={leaving}
    />
    <motion.div
      // data-bw-urgent: not a layer for useLayerOpen, so the pop-up never waits on itself (#271).
      ref={cardRef}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-bw-urgent=""
      tabIndex={-1}
      initial={{ opacity: 0, y: -24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -24, scale: 0.97 }}
      transition={springs.snappy}
      // Figma: Notifications / Urgent popup — lime card docked under the status bar.
      className="bw-pane-float bg-accent text-accent-foreground fixed left-4 right-4 bw-status-clear-inset mx-auto max-w-[420px] z-[183] rounded-[24px] p-5 flex flex-col gap-3 select-none"
      style={{ top: 'calc(var(--safe-top) + 4px)', ...leaving }}
    >
      <div className="flex items-center gap-2 min-w-0">
        {urgent && <span className="inline-flex items-center h-4 px-1.5 rounded-full bg-destructive-solid text-white bw-label-xs shrink-0">{t('Urgent')}</span>}
        <span className="flex-1 min-w-0 bw-label-xs truncate">{bandName && isEventInvite ? t('{band} invites you', { band: bandName }) : eyebrowLabel}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          aria-label={t('Dismiss alert')}
          className="-m-3 w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer active:scale-90 transition-transform"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen();
          }
        }}
        className="flex flex-col gap-2 min-w-0 cursor-pointer"
      >
        <span id={titleId} className="bw-h3 [overflow-wrap:anywhere] line-clamp-2"><NoteText text={title} /></span>
        <span className="bw-body-md truncate">{subtitle}</span>
      </div>

      <PillButton
        variant="white"
        size="md"
        onClick={onOpen}
        className="mt-1"
        trailingIcon={<ArrowUpRight className="w-[18px] h-[18px]" />}
      >
        {actionLabel}
      </PillButton>
    </motion.div>
    </>
  );
};
