import React from 'react';
import { PillField } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';

/*
 * A song's length as minutes : seconds. Phone number pads have no colon key,
 * so one "3:30" field can't be typed there, and "330" was read as 330 seconds
 * (5:30). Two fields, digits only (UX review 12-15; the song form had them).
 */

/** Seconds from the two fields, or undefined when both are empty. */
export function durationSeconds(min: string, sec: string): number | undefined {
  const m = parseInt(min || '0', 10) || 0;
  const s = Math.min(59, parseInt(sec || '0', 10) || 0);
  const total = m * 60 + s;
  return total > 0 ? total : undefined;
}

/** The two fields' text for a length in seconds ("" when there is none). */
export function durationParts(seconds?: number | null): { min: string; sec: string } {
  if (!seconds || seconds <= 0) return { min: '', sec: '' };
  return { min: String(Math.floor(seconds / 60)), sec: String(seconds % 60).padStart(2, '0') };
}

export interface DurationFieldProps {
  min: string;
  sec: string;
  onMin: (v: string) => void;
  onSec: (v: string) => void;
  /** The onboarding sheet: fields on its dark surface. */
  tone?: 'default' | 'sheet';
  className?: string;
}

export const DurationField: React.FC<DurationFieldProps> = ({ min, sec, onMin, onSec, tone = 'default', className }) => {
  const t = useT();
  const sheet = tone === 'sheet';
  return (
    <fieldset className={className ?? 'flex flex-col gap-2'}>
      <legend className={sheet ? 'bw-label-sm text-white/70 mb-2' : 'bw-label-sm text-muted-foreground mb-2'}>{t('Duration')}</legend>
      <div className="flex items-center gap-2">
        <PillField
          label={t('Minutes')}
          hideLabel
          tone={tone}
          className="w-24"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={2}
          value={min}
          onChange={(e) => onMin(e.target.value.replace(/\D/g, '').slice(0, 2))}
          placeholder="4"
          trailing={<span className="bw-label-xs opacity-70">{t('min')}</span>}
        />
        <span className="bw-h2" aria-hidden>
          :
        </span>
        <PillField
          label={t('Seconds')}
          hideLabel
          tone={tone}
          className="w-24"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={2}
          value={sec}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, 2);
            onSec(v && parseInt(v, 10) > 59 ? '59' : v);
          }}
          onBlur={() => sec.length === 1 && onSec(`0${sec}`)}
          placeholder="00"
          trailing={<span className="bw-label-xs opacity-70">{t('sec')}</span>}
        />
      </div>
    </fieldset>
  );
};
