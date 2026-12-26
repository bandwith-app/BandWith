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
    case 'tangerine': return t('Light blue');
    case 'teal': return t('Teal');
    case 'orchid': return t('Lilac');
    case 'amber': return t('Navy');
    case 'cyan': return t('Blue');
    case 'emerald': return t('Mint');
    case 'moss': return t('Lavender');
  }
};

/**
 * Band details › Calendar color: Automatic or one of the curated colors
 * (lib/bandColor). A radio group: Automatic on its own line, then the eight
 * colors on ONE row that spans the pane, or on two full rows of four where
 * eight dots would touch (a pane under 17rem), so there is never a
 * half-empty line. Each color is a target as wide as its share of the row
 * (34 px at least, like a calendar day) and 44 px tall; the chosen one gets
 * a ring and a check, Automatic the inverse surface (Part U: never lime).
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
      <div role="radiogroup" aria-label={t('Calendar color')} className="@container flex flex-col items-stretch gap-1.5 min-w-0 max-w-[30rem]">
        <button
          type="button"
          role="radio"
          aria-checked={auto}
          onClick={() => onChange(null)}
          className={cn(
            'self-start h-11 px-4 rounded-full inline-flex items-center gap-2 bw-label-sm whitespace-nowrap transition-colors active:scale-[var(--press-scale,0.97)] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            auto ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border border-foreground/25 text-foreground',
          )}
        >
          {auto ? <Check className="w-3.5 h-3.5 shrink-0" aria-hidden /> : null}
          {automatic && <BandDot color={{ key: automatic, hex: bandColorHex(automatic) }} />}
          {t('Automatic', { context: 'color' })}
        </button>
        {/* The first and the last dot of a row sit on the pane's edges: the grid is pulled out by half of what a cell has around its 28 px dot. */}
        <div
          data-band-swatches
          className="grid [--band-swatch-cols:4] @[17rem]:[--band-swatch-cols:8] grid-cols-[repeat(var(--band-swatch-cols),minmax(0,1fr))]"
          style={{ marginInline: 'calc((1.75rem - (100% - 1.75rem) / (var(--band-swatch-cols) - 1)) / 2)' }}
        >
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
                className="group min-w-0 h-11 flex items-center justify-center text-foreground active:scale-[var(--press-scale,0.97)] transition-transform focus:outline-none"
              >
                <span
                  data-band-swatch={c.key}
                  className={cn(
                    'w-7 h-7 rounded-full border-[1.5px] border-current flex items-center justify-center',
                    'outline-offset-[3px] group-focus-visible:outline-2 group-focus-visible:outline-ring',
                    on && 'outline-[1.5px] outline-foreground',
                  )}
                  style={{ backgroundColor: c.hex }}
                >
                  {on && <Check className={cn('w-4 h-4', c.key === 'tangerine' || c.key === 'moss' || c.key === 'orchid' || c.key === 'emerald' ? 'text-black' : 'text-white')} aria-hidden />}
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
