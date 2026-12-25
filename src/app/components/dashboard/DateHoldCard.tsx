import React from 'react';
import { Check, Clock, Loader2, MapPin, X } from '@/app/components/icons';
import { BandDot, BwSheet, PillButton } from '@/app/components/bw';
import { DayColumn, DotLine } from '@/app/components/calendar/DateRow';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { cn } from '@/app/components/ui/utils';
import { useHoldAnswer } from '@/app/hooks/useHoldAnswer';
import type { BandColor } from '@/lib/bandColor';
import { holdDay, holdPlace, holdTime, type DateHold, type HoldAnswer } from '@/lib/dateHolds';
import { useT } from '@/lib/i18n';
import type { RowAnswer } from '@/lib/rowAnswer';

/**
 * A possible gig that's still a quote (178): the member sees the day, the
 * time and the place, nothing else, and says whether they're free.
 * The answer goes to the band's admins.
 *
 * One component for the whole app: `row` in the Calendar's list (a tap opens
 * its sheet), `card` in the sheet itself. Same answers, same words.
 */
export const DateHoldCard: React.FC<{
  hold: DateHold;
  as?: 'card' | 'row';
  /** `row`: the id its day scrolls to. */
  domId?: string;
  /** `row`: a tap on it, away from the answers. */
  onOpen?: () => void;
  /** Several bands: the band's name with the date. */
  showBand?: boolean;
  /** People in several bands: the band's dot next to its name (lib/bandColor). */
  bandColor?: BandColor;
  onAnswered?: (eventId: string, answer: HoldAnswer) => void;
  /** The date became free while the card was open (quote declined…). */
  onGone?: (eventId: string) => void;
  /** `card`: a note to the admins with the answer given. */
  onNote?: (eventId: string, answer: RowAnswer) => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}> = ({ hold, as = 'card', domId, onOpen, showBand, bandColor, onAnswered, onGone, onNote, onShowToast }) => {
  const t = useT();
  const { answer, saving, answerWith } = useHoldAnswer(hold, { onShowToast, onAnswered, onGone });
  const time = holdTime(hold) || t('Time not set yet');
  const place = holdPlace(hold) || t('Place not set yet');
  const row = as === 'row';

  const band = showBand && hold.bandName && (
    <span className="flex items-center gap-1.5 min-w-0 bw-label-sm">
      {bandColor && <BandDot color={bandColor} size={8} />}
      <span className="text-muted-foreground truncate">{hold.bandName}</span>
    </span>
  );

  // Busy, not disabled: focus stays on the button; answerWith ignores repeat taps.
  const choice = (value: HoldAnswer, label: string, Icon: typeof Check) => {
    const on = answer === value;
    const glyph = row ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0';
    const icon = saving === value ? <Loader2 className={cn(glyph, 'animate-spin')} aria-hidden /> : on ? <Icon className={glyph} aria-hidden /> : undefined;
    const tap = (e: React.MouseEvent) => {
      e.stopPropagation();
      void answerWith(value);
    };
    return row ? (
      <button
        type="button"
        aria-pressed={on}
        aria-busy={saving === value}
        onClick={tap}
        className={cn(
          'relative flex-1 min-w-0 min-h-11 px-3 py-2 rounded-full inline-flex items-center justify-center gap-1.5 bw-label-sm cursor-pointer',
          'active:scale-[var(--press-scale,0.97)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
          on ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border-[1.5px] border-foreground/40 text-foreground',
        )}
      >
        {icon}
        {label}
      </button>
    ) : (
      <PillButton
        size="md"
        variant={!on ? 'outline' : value === 'free' ? 'primary' : 'dark'}
        className="min-w-0 px-3 whitespace-normal leading-tight h-auto min-h-11 py-2"
        icon={icon}
        aria-pressed={on}
        aria-busy={saving === value}
        onClick={tap}
      >
        {label}
      </PillButton>
    );
  };
  const choices = (
    <div className={row ? 'flex gap-2' : 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2'} role="group" aria-label={t('Are you free?')}>
      {choice('free', t("I'm free"), Check)}
      {choice('busy', t("I can't"), X)}
    </div>
  );

  if (row) {
    return (
      <div
        id={domId}
        data-testid="hold-row"
        data-date={hold.date.slice(0, 10)}
        className="relative rounded-[24px] p-4 flex flex-col gap-3 bg-card text-card-foreground cursor-pointer"
        onClick={onOpen}
      >
        <button
          type="button"
          className="absolute inset-0 rounded-[24px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          aria-labelledby={`${domId}-name`}
        />
        <div className="flex items-start gap-3">
          <DayColumn date={hold.date} />
          <div id={`${domId}-name`} className="flex-1 min-w-0 flex flex-col gap-1.5">
            <h3 className={ROW_TITLE}>{t('Possible gig')}</h3>
            <DotLine parts={[time, place]} className="text-muted-foreground" />
            {band}
          </div>
        </div>
        {choices}
      </div>
    );
  }

  return (
    <section
      className="rounded-[24px] p-4 flex flex-col gap-4 bg-card text-card-foreground min-w-0"
      aria-label={t('Possible gig – keep the date free')}
      data-testid="date-hold-card"
    >
      <div className="flex flex-col gap-1 min-w-0">
        {band}
        <h3 className="bw-h3 [overflow-wrap:anywhere]">{t('Possible gig – keep the date free')}</h3>
      </div>

      <div className="flex flex-col gap-2 min-w-0">
        <span className="bw-h1 [overflow-wrap:anywhere]">{holdDay(hold.date)}</span>
        <span className="flex items-center gap-2 bw-body-md min-w-0">
          <Clock className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 [overflow-wrap:anywhere]">{time}</span>
        </span>
        <span className="flex items-center gap-2 bw-body-md min-w-0">
          <MapPin className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 [overflow-wrap:anywhere]">{place}</span>
        </span>
      </div>

      {choices}

      <p className={cn('bw-body-sm text-muted-foreground', !answer && 'sr-only')} role="status">
        {answer === 'free'
          ? t("You said you're free. We'll tell you if it's confirmed.")
          : answer === 'busy'
            ? t("You said you can't. You can change it until it's confirmed.")
            : ''}
      </p>
      {onNote && answer && !saving && (
        <PillButton size="md" variant="outline" onClick={() => onNote(hold.eventId, answer === 'free' ? 'yes' : 'no')}>
          {t('Add a note')}
        </PillButton>
      )}
    </section>
  );
};

/**
 * One hold in a sheet, over whatever is open: a hold notice, a row of Home or
 * a hold in the calendar opens it directly (also on the Duo Laptop pose, where
 * Home sits under the desk).
 */
export const DateHoldSheet: React.FC<{
  hold: DateHold | null;
  onClose: () => void;
  onNote?: (eventId: string, answer: RowAnswer) => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}> = ({ hold, onClose, onNote, onShowToast }) => {
  const t = useT();
  return (
    <BwSheet open={!!hold} onClose={onClose} overline={hold?.bandName || undefined} title={t('Possible gig')} portal>
      {hold && <DateHoldCard hold={hold} onNote={onNote} onShowToast={onShowToast} onGone={onClose} />}
    </BwSheet>
  );
};
