import React from 'react';
import { PillField } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { keepTaps, tapBpm } from '@/lib/tempo';
import { cleanBpm, scaleBpm } from '@/lib/songFields';

/*
 * A song's tempo (song editor redesign, 12-15): the BPM box with Tap (tap
 * along to set it) and Half / Double (a tap or a detection often lands on half or
 * double tempo). The same control in the song form, the quick add, the
 * onboarding and a member's suggested change.
 */

/** In a row of three (key, BPM, length): the box in its place, the buttons on a line of their own under it. */
export const BPM_IN_ROW = 'contents [&>*:last-child]:order-last [&>*:last-child]:col-start-2 [&>*:last-child]:col-span-2';

export interface BpmFieldProps {
  value: string;
  onChange: (bpm: string) => void;
  /** Half (0.5) or Double (2), where more than the number follows it. */
  onScale?: (by: number) => void;
  label?: string;
  hideLabel?: boolean;
  tone?: 'default' | 'sheet';
  className?: string;
  id?: string;
}

export const BpmField: React.FC<BpmFieldProps> = ({ value, onChange, onScale = (by) => onChange(scaleBpm(value, by)), label = 'BPM', hideLabel, tone = 'default', className, id }) => {
  const t = useT();
  const [taps, setTaps] = React.useState<number[]>([]);
  const sheet = tone === 'sheet';
  const tap = () => {
    haptic.tap();
    const next = keepTaps(taps, performance.now());
    setTaps(next);
    const bpm = tapBpm(next);
    if (bpm) onChange(String(bpm));
  };
  const small = cn(
    'h-9 min-w-9 px-2.5 rounded-full border bw-label-xs flex items-center justify-center select-none touch-manipulation',
    sheet ? 'border-white/25 text-white active:bg-white active:text-black' : 'border-border active:bg-foreground active:text-background',
  );
  return (
    <div className={cn('flex flex-col gap-2 min-w-0', className)} data-bpm-field>
      <PillField
        id={id}
        label={label}
        hideLabel={hideLabel}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={3}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(cleanBpm(e.target.value))}
        placeholder="120"
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={cn(small, 'px-3.5')} onClick={tap} aria-label={t('Tap the tempo')}>
          {t('Tap')}
          {taps.length > 1 && <span className="opacity-60 ml-1">· {taps.length}</span>}
        </button>
        {Number(value) > 0 && (
          <span className="flex items-center gap-1" role="group" aria-label={t('Half or double tempo')}>
            <button type="button" className={small} onClick={() => onScale(0.5)} aria-label={t('Half tempo')}>
              {t('Half')}
            </button>
            <button type="button" className={small} onClick={() => onScale(2)} aria-label={t('Double tempo')}>
              {t('Double')}
            </button>
          </span>
        )}
      </div>
    </div>
  );
};
