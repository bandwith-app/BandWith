/**
 * App 2.0 · a date I said no to, opened from the calendar or from a notice
 * about it: what it is, and the way to change my mind. If someone is booked in
 * my place it says who, and offers the chat with an admin instead of a yes
 * that would put two people on one spot.
 */
import React, { useEffect, useState } from 'react';
import { Clock, Loader2, MapPin } from '@/app/components/icons';
import { BwSheet, PillButton } from '@/app/components/bw';
import { AlsoOn } from '@/app/components/event/AlsoThatDay';
import { holdDay } from '@/lib/dateHolds';
import { everyDateLine } from '@/lib/everyDate';
import type { AdminsTold } from '@/lib/adminsToTell';
import { useT } from '@/lib/i18n';
import type { GivenAnswer } from '@/lib/rowAnswer';
import { whoPlaysForMe } from '@/lib/services/deputies';

export interface DeclinedDate {
  eventId: string;
  title: string;
  date?: string | null;
  /** "9 PM–12 AM"; none set yet: null. */
  time?: string | null;
  place?: string | null;
  bandName?: string;
  /** A repeating rehearsal: the answer is for all its dates. */
  repeats?: boolean;
}

export const DeclinedDateSheet: React.FC<{
  date: DeclinedDate | null;
  userId?: string | null;
  today: string;
  /** Known already: who plays in my place (the row's button has just asked). */
  taken?: string | null;
  given?: GivenAnswer;
  onYes: (eventId: string) => void;
  onUndo: (eventId: string) => void;
  onMessageAdmin: (eventId: string) => void;
  /** Whoever runs the band opens the date itself. */
  onOpenEvent?: (eventId: string) => void;
  onClose: () => void;
  /** I3: an admin's yes reaches the other admins, or nobody. */
  tells?: AdminsTold;
}> = ({ date, userId, today, taken, given, onYes, onUndo, onMessageAdmin, onOpenEvent, onClose, tells = 'admins' }) => {
  const t = useT();
  const id = date?.eventId ?? null;
  const past = !!date?.date && date.date.slice(0, 10) < today;
  const [spot, setSpot] = useState<{ id: string; sub: string | null } | 'failed' | null>(null);
  const [tries, setTries] = useState(0);
  const waiting = given?.answer === 'no' && given.state === 'waiting';
  useEffect(() => {
    if (!id || !userId || past || waiting) return;
    if (taken) return setSpot({ id, sub: taken });
    let current = true;
    setSpot(null);
    whoPlaysForMe(id, userId).then(
      (sub) => current && setSpot({ id, sub }),
      () => current && setSpot('failed'),
    );
    return () => {
      current = false;
    };
  }, [id, userId, taken, past, waiting, tries]);

  const known = spot && spot !== 'failed' && spot.id === id ? spot : null;
  const sub = known?.sub ?? null;
  const say = past
    ? t('This date has passed.')
    : waiting
      ? t("The band's admins haven't been told yet.")
      : spot === 'failed'
        ? t('No connection. Try again when you are online.')
        : sub
          ? t("{name} is playing in your place. If you can make it after all, write to the admin.", { name: sub })
          : tells === 'nobody'
            ? t('If you can make it after all, say so here.')
            : tells === 'others'
              ? t('If you can make it after all, say so here: the other admins will be told.')
              : t("If you can make it after all, say so here: the band's admins will be told.");

  const line = (Icon: typeof Clock, text: string) => (
    <span className="flex items-center gap-2 bw-body-md min-w-0">
      <Icon className="w-4 h-4 shrink-0" aria-hidden />
      <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
    </span>
  );

  return (
    <BwSheet
      open={!!date}
      onClose={onClose}
      overline={t("You can't make it")}
      title={date?.title ?? ''}
      footer={
        !date || past ? undefined : (
          <div className="flex flex-col gap-2" data-testid="declined-date-actions">
            {waiting ? (
              <PillButton variant="primary" onClick={() => { onClose(); onUndo(date.eventId); }}>{t('Undo')}</PillButton>
            ) : spot === 'failed' ? (
              <PillButton variant="primary" onClick={() => setTries((n) => n + 1)}>{t('Try again')}</PillButton>
            ) : sub ? (
              onOpenEvent ? (
                <PillButton variant="primary" onClick={() => { onClose(); onOpenEvent(date.eventId); }}>{t('Open', { context: 'verb' })}</PillButton>
              ) : (
                <PillButton spoken={t('Message the admin')} variant="primary" onClick={() => { onClose(); onMessageAdmin(date.eventId); }}>{t('Message', { context: 'verb' })}</PillButton>
              )
            ) : (
              <PillButton
                variant="primary"
                aria-busy={!known}
                icon={known ? undefined : <Loader2 className="w-4 h-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />}
                onClick={() => {
                  if (!known) return;
                  onClose();
                  onYes(date.eventId);
                }}
              >
                {t('I can make it')}
              </PillButton>
            )}
          </div>
        )
      }
    >
      {date && (
        <div className="flex flex-col gap-4" data-testid="declined-date">
          <div className="flex flex-col gap-2 min-w-0">
            {date.bandName && <span className="bw-label-sm">{date.bandName}</span>}
            {date.date && <span className="bw-h2 [overflow-wrap:anywhere]">{holdDay(date.date)}</span>}
            {line(Clock, date.time || t('Time not set yet'))}
            {line(MapPin, date.place || t('Place not set yet'))}
          </div>
          {!past && !sub && <AlsoOn eventId={date.eventId} date={date.date} bandName={date.bandName} />}
          <p className="bw-body-md" role="status">{say}</p>
          {!past && date.repeats && <p className="bw-body-sm">{everyDateLine()}</p>}
        </div>
      )}
    </BwSheet>
  );
};
