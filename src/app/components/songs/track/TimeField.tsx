/** The time signature, with the song's other numbers. */
import React from 'react';
import { ChevronDown } from '@/app/components/icons';
import type { SongEdit } from '@/app/components/songs/useSongEdit';
import { useT } from '@/lib/i18n';
import { COMMON_TIMES, DEFAULT_TIME, meterOf, normalizeTime } from '@/lib/meter';
import { meterFor, planWithMeter } from '@/lib/track/plan';

export const TimeField: React.FC<{ edit: SongEdit }> = ({ edit }) => {
  const t = useT();
  const id = React.useId();
  /** The chart's: a song that says the same has none of its own. */
  const base = normalizeTime(edit.draft.chart?.time) ?? DEFAULT_TIME;
  const time = normalizeTime(edit.draft.timeSignature) ?? base;
  const choose = (picked: string) => {
    const own = picked === base && meterOf(picked).den <= 4 ? '' : picked;
    const most = meterOf(own || base).beats.length - 1;
    edit.setDraft((d) => {
      const next = { ...d, timeSignature: own, pickupBeats: Math.min(d.pickupBeats, most) };
      return d.plan ? { ...next, plan: planWithMeter(d.plan, meterFor(d), meterFor(next)) } : next;
    });
  };
  return (
    <div className="flex flex-col gap-2 min-w-0">
      <label htmlFor={id} className="bw-label-sm text-muted-foreground">{t('Time', { context: 'meter' })}</label>
      <div className="relative">
        <select
          id={id}
          aria-label={t('Time signature')}
          value={time}
          onChange={(e) => choose(e.target.value)}
          className="w-full h-[52px] pl-3 pr-7 rounded-full border bg-field border-border text-[18px] font-medium outline-none appearance-none focus:border-2 focus:border-foreground"
        >
          {[...new Set<string>([...COMMON_TIMES, time])].map((x) => <option key={x}>{x}</option>)}
        </select>
        <ChevronDown aria-hidden className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none text-muted-foreground" />
      </div>
    </div>
  );
};
