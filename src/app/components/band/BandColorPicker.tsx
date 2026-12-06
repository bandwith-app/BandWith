import React from 'react';
import { Check } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { BandDot } from '@/app/components/bw/BandDot';
import { useT } from '@/lib/i18n';
import { BAND_COLORS, bandColorHex, type BandColorKey } from '@/lib/bandColor';

type T = ReturnType<typeof useT>;

/** The palette's names, for the swatches' labels (a color is never the only cue). */
const colorName = (t: T, key: BandColorKey): string => {
  switch (key) {
    case 'violet': return t('Violet');
    case 'tangerine': return t('Tangerine');
    case 'teal': return t('Teal');
    case 'orchid': return t('Orchid');
    case 'amber': return t('Amber');
    case 'cyan': return t('Cyan');
    case 'emerald': return t('Emerald');
    case 'moss': return t('Moss');
  }
};

/**
 * Band details › Calendar color: Automatic or one of the curated colors
 * (lib/bandColor). A radio group of 44 px targets; the chosen swatch gets a
 * ring and a check, Automatic the inverse surface (Part U: never lime).
 */
export const BandColorPicker: React.FC<{
  /** The band's pick; null = Automatic. */
  value: BandColorKey | null;
  onChange: (value: BandColorKey | null) => void;
  /** The color Automatic gives this band today, shown on its pill. */
  automatic?: BandColorKey;
}> = ({ value, onChange, automatic }) => {
  const t = useT();
  const auto = value === null;
  return (
    <div className="flex flex-col gap-2 min-w-0">
      <span className="bw-label-sm text-muted-foreground">{t('Calendar color')}</span>
      {/* Automatic on its own line, then the palette as 4 × 2: no orphan swatch in a narrow pane (closed Duo, phone). */}
      <div role="radiogroup" aria-label={t('Calendar color')} className="flex flex-col items-start gap-2">
        <button
          type="button"
          role="radio"
          aria-checked={auto}
          onClick={() => onChange(null)}
          className={cn(
            'h-11 px-4 rounded-full inline-flex items-center gap-2 bw-label-sm whitespace-nowrap transition-colors active:scale-[var(--press-scale,0.97)] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            auto ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border border-foreground/25 text-foreground',
          )}
        >
          {auto ? <Check className="w-3.5 h-3.5 shrink-0" aria-hidden /> : null}
          {automatic && <BandDot color={{ key: automatic, hex: bandColorHex(automatic) }} />}
          {t('Automatic', { context: 'color' })}
        </button>
        <div className="grid grid-cols-4 gap-1 -ml-1.5">
        {BAND_COLORS.map((c) => {
          const on = value === c.key;
          return (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={colorName(t, c.key)}
              title={colorName(t, c.key)}
              onClick={() => onChange(c.key)}
              className={cn(
                'w-11 h-11 rounded-full flex items-center justify-center text-foreground border-[1.5px] transition-colors active:scale-[var(--press-scale,0.97)] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                on ? 'border-foreground' : 'border-transparent',
              )}
            >
              <span
                data-band-swatch={c.key}
                className="w-7 h-7 rounded-full border-[1.5px] border-current flex items-center justify-center"
                style={{ backgroundColor: c.hex }}
              >
                {on && <Check className="w-4 h-4 text-white" aria-hidden />}
              </span>
            </button>
          );
        })}
        </div>
      </div>
      <span className="bw-body-sm text-muted-foreground">
        {t('Marks this band’s events for members who play in more than one band.')}
      </span>
    </div>
  );
};
