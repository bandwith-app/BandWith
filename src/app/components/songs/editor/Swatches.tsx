import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { BAND_INKS, inkVar, type Ink } from '@/lib/songPage/inks';

/** The band's colors in a row (Repertoire 2.0, block 15); the first takes the color off. `off`: nothing to color yet. */
export const Swatches: React.FC<{ label: string; value?: Ink; onPick: (ink?: Ink) => void; off?: boolean; className?: string }> = ({ label, value, onPick, off, className }) => {
  const t = useT();
  return (
    <div role="group" aria-label={label} data-swatches className={cn('flex flex-wrap items-center', off && 'opacity-40', className)}>
      {[[undefined, 'No color'] as const, ...BAND_INKS].map(([ink, name]) => {
        const said = ink ? t(name, { context: 'color' }) : t('No color');
        const on = !off && value === ink;
        return (
          <button key={name} type="button" aria-label={said} title={said} aria-pressed={on} aria-disabled={off || undefined} data-ink={ink ?? 'none'} onClick={() => !off && onPick(ink)} className="shrink-0 w-11 h-11 flex items-center justify-center">
            <span
              aria-hidden
              className={cn('w-7 h-7 rounded-full flex items-center justify-center', on && 'outline-2 outline-offset-2 outline-foreground', !ink && 'border-[1.5px] border-foreground text-[13px] font-semibold')}
              style={ink ? { background: inkVar(ink) } : undefined}
            >
              {!ink && 'A'}
            </span>
          </button>
        );
      })}
    </div>
  );
};
