/**
 * "Ends: never / on a date / after N times" for a repeating event, with the
 * line that says what it makes: "13 REHEARSALS · EVERY TUESDAY · DEC 22 –
 * MAR 16" (owner request Dec 15). Kind-agnostic: the caller names the dates.
 */
import React from 'react';
import { t, dateName } from '@/lib/i18n';
import { Segmented } from '@/app/components/composer/Composer';
import { DatePicker } from '@/app/components/ui/DatePicker';
import { MAX_TIMES, seriesSpan, withSeriesEnd, type SeriesEnd } from '@/lib/seriesEnds';
import { monthlyOccurrence } from '@/lib/recurrence';

const shortDay = (ymd: string) => dateName(new Date(`${ymd}T12:00:00`), { month: 'short', day: 'numeric' });

export interface SeriesEndsFieldProps {
  /** The first date (YYYY-MM-DD). */
  startYmd: string;
  /** The repeat: { frequency, interval }. */
  cadence: { frequency: string; interval: number };
  value: SeriesEnd;
  onChange: (end: SeriesEnd) => void;
  /** "EVERY TUESDAY". */
  cadenceLabel: string;
  /** "13 rehearsals". */
  countLabel: (count: number) => string;
  accentColor?: string;
  idPrefix?: string;
}

export const SeriesEndsField: React.FC<SeriesEndsFieldProps> = ({ startYmd, cadence, value, onChange, cadenceLabel, countLabel, accentColor, idPrefix = 'series-ends' }) => {
  const span = seriesSpan(startYmd, withSeriesEnd({ ...cadence }, value, startYmd));
  const fallbackUntil = monthlyOccurrence(startYmd, 3) || startYmd;
  return (
    <div className="flex flex-col gap-2" data-testid="series-ends">
      <span className="bw-label-sm text-muted-foreground" id={`${idPrefix}-label`}>{t('Ends')}</span>
      <Segmented<SeriesEnd['mode']>
        label={t('Ends')}
        size="sm"
        value={value.mode}
        options={[
          { value: 'never', label: t('Never') },
          { value: 'on', label: t('On a date') },
          { value: 'after', label: t('After…') },
        ]}
        onChange={(mode) => {
          if (mode === value.mode) return;
          if (mode === 'never') onChange({ mode });
          else if (mode === 'on') onChange({ mode, until: span?.last || fallbackUntil });
          else onChange({ mode, times: span?.count && span.count >= 2 ? span.count : 13 });
        }}
      />
      {value.mode === 'on' && (
        <DatePicker
          id={`${idPrefix}-until`}
          value={value.until}
          min={startYmd}
          onChange={(d) => onChange({ mode: 'on', until: d < startYmd ? startYmd : d })}
          accentColor={accentColor}
          placeholder={t('Last date')}
        />
      )}
      {value.mode === 'after' && (
        <label className="flex items-center gap-3 h-12 px-4 rounded-full bg-field" htmlFor={`${idPrefix}-times`}>
          <input
            id={`${idPrefix}-times`}
            type="number"
            inputMode="numeric"
            min={2}
            max={MAX_TIMES}
            value={value.times}
            onChange={(e) => {
              const n = Math.round(Number(e.target.value));
              if (Number.isFinite(n)) onChange({ mode: 'after', times: Math.min(Math.max(n, 2), MAX_TIMES) });
            }}
            className="w-16 bg-transparent bw-body-md outline-none"
            aria-label={t('How many times')}
          />
          <span className="bw-body-md text-muted-foreground">{t('times')}</span>
        </label>
      )}
      <p className="bw-label-xs text-muted-foreground" aria-live="polite" data-testid="series-summary">
        {span
          ? [countLabel(span.count), cadenceLabel, `${shortDay(span.first)} – ${shortDay(span.last)}`].join(' · ')
          : [cadenceLabel, t('No end date')].join(' · ')}
      </p>
    </div>
  );
};
