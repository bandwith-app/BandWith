/**
 * "I can't" on a rehearsal that repeats (355): only the date on screen, or all of them. Asked once, on every
 * road to that answer; closed, nothing was said.
 */
import React from 'react';
import { BwSheet, PillButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import { nightName } from '@/lib/oneNight';

export type WhichDates = 'night' | 'all';
export interface AskedDates {
  title: string;
  night: string;
}

export const WhichDatesSheet: React.FC<{ asked: AskedDates | null; onPick: (which: WhichDates | null) => void }> = ({ asked, onPick }) => {
  const t = useT();
  return (
    <BwSheet
      open={!!asked}
      onClose={() => onPick(null)}
      overline={asked?.title}
      title={t('Which dates can’t you make?')}
      zIndex={210}
      footer={
        <div className="flex flex-col gap-2" data-testid="which-dates">
          <PillButton onClick={() => onPick('night')}>{asked ? t('Only {date}', { date: nightName(asked.night) }) : ''}</PillButton>
          <PillButton variant="outline" onClick={() => onPick('all')}>{t('All dates')}</PillButton>
        </div>
      }
    >
      <p className="bw-body-md">{t('Say no to one date and you’re still in for the others.')}</p>
    </BwSheet>
  );
};
