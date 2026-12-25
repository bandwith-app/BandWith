/**
 * App 2.0 · Calendar: a possible gig (178) as a row, answered right here with
 * one tap, and the other answer one tap away. The row opens its sheet (day,
 * time and place in full).
 */
import React, { useEffect, useState } from 'react';
import { Check, Loader2, X } from '@/app/components/icons';
import { BandDot } from '@/app/components/bw';
import { cn } from '@/app/components/ui/utils';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import type { BandColor } from '@/lib/bandColor';
import { answerDateHold, holdPlace, holdTime, type DateHold, type HoldAnswer } from '@/lib/dateHolds';
import { useT } from '@/lib/i18n';
import { DayColumn } from './DateRow';

export const HoldRow: React.FC<{
  hold: DateHold;
  domId: string;
  showBand?: boolean;
  bandColor?: BandColor;
  onOpen: () => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}> = ({ hold, domId, showBand, bandColor, onOpen, onShowToast }) => {
  const t = useT();
  const [answer, setAnswer] = useState<HoldAnswer | null>(hold.myAnswer);
  const [saving, setSaving] = useState<HoldAnswer | null>(null);
  // A reload with a newer answer (another device, its sheet) wins.
  useEffect(() => setAnswer(hold.myAnswer), [hold.myAnswer]);

  const say = async (next: HoldAnswer) => {
    if (saving || next === answer) return;
    const before = answer;
    setAnswer(next);
    setSaving(next);
    const res = await answerDateHold(hold.eventId, next, hold);
    setSaving(null);
    if (!res.error) return;
    setAnswer(before);
    onShowToast?.(
      res.changed
        ? t('The date changed. Check it and answer again.')
        : res.timeChanged
          ? t('The time changed. Check it and answer again.')
          : res.gone
            ? t('The date is free again')
            : t("Couldn't save your answer. Try again."),
      res.changed || res.timeChanged || res.gone ? 'info' : 'error',
    );
  };

  const meta = [holdTime(hold) || t('Time not set yet'), holdPlace(hold) || t('Place not set yet')].join(' · ');
  const choice = (value: HoldAnswer, label: string, Icon: typeof Check) => {
    const on = answer === value;
    return (
      <button
        type="button"
        aria-pressed={on}
        aria-busy={saving === value}
        onClick={(e) => {
          e.stopPropagation();
          void say(value);
        }}
        className={cn(
          'relative flex-1 min-w-0 min-h-11 px-3 py-2 rounded-full inline-flex items-center justify-center gap-1.5 bw-label-sm cursor-pointer',
          'active:scale-[var(--press-scale,0.97)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
          on ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border-[1.5px] border-foreground/40 text-foreground',
        )}
      >
        {saving === value ? <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden /> : on ? <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden /> : null}
        {label}
      </button>
    );
  };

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
          <span className="bw-label-sm text-muted-foreground line-clamp-2">{meta.replace(/(\d) ([AP]M)\b/g, '$1\u00a0$2')}</span>
          {showBand && hold.bandName && (
            <span className="flex items-center gap-1.5 min-w-0 bw-label-sm">
              {bandColor && <BandDot color={bandColor} size={8} />}
              <span className="text-muted-foreground truncate">{hold.bandName}</span>
            </span>
          )}
        </div>
      </div>
      <div className="flex gap-2" role="group" aria-label={t('Are you free?')}>
        {choice('free', t("I'm free"), Check)}
        {choice('busy', t("I can't"), X)}
      </div>
    </div>
  );
};
