import { Check } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { BW_LIME, BW_INK, brandTheme, normalizeBrandColor } from '@/lib/quoteBrand';

/** Swatches that read well on the light quote page (each passes the contrast rules in quoteBrand). */
export const BRAND_SWATCHES = ['#0E5E6F', '#1E3A8A', '#6D28D9', '#B91C1C', '#C2410C', '#047857', '#7C5C2E'] as const;

/**
 * The colour of the band's client documents (quote page, invoice, PDF).
 * Empty = the BandWith colors (ink + lime).
 */
export function BrandColorPicker({ value, onChange }: { value?: string | null; onChange: (color: string) => void }) {
  const t = useT();
  const picked = normalizeBrandColor(value);
  const theme = brandTheme(picked);
  const swatch = (color: string | null, label: string) => {
    const on = picked === color;
    return (
      <button
        key={color ?? 'bw'}
        type="button"
        role="radio"
        aria-checked={on}
        aria-label={label}
        title={label}
        onClick={() => onChange(color ?? '')}
        className="relative w-11 h-11 rounded-full shrink-0 flex items-center justify-center ring-offset-2 ring-offset-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{
          background: color ?? `linear-gradient(135deg, ${BW_INK} 0 50%, ${BW_LIME} 50% 100%)`,
          boxShadow: on ? `0 0 0 2px var(--background), 0 0 0 4px ${color ?? BW_INK}` : 'inset 0 0 0 1px rgba(0,0,0,0.12)',
        }}
      >
        {on && <Check className="w-4 h-4" style={{ color: color ? brandTheme(color).action.fg : BW_LIME }} aria-hidden />}
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="bw-label-sm text-foreground">{t('Brand color')}</span>
        <span className="bw-body-sm text-muted-foreground">
          {t('Your quotes and invoices wear it for the client, next to your logo. No color of your own? Keep the BandWith colors.')}
        </span>
      </div>
      <div role="radiogroup" aria-label={t('Brand color')} className="flex flex-wrap items-center gap-2">
        {swatch(null, t('BandWith colors'))}
        {BRAND_SWATCHES.map((c) => swatch(c, t('Color {hex}', { hex: c })))}
        <label className="relative w-11 h-11 rounded-full shrink-0 overflow-hidden cursor-pointer" style={{ boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.12)', background: 'conic-gradient(#f43f5e, #f59e0b, #84cc16, #06b6d4, #6366f1, #d946ef, #f43f5e)' }}>
          <span className="sr-only">{t('Custom color')}</span>
          <input
            type="color"
            aria-label={t('Custom color')}
            value={picked ?? '#0E5E6F'}
            onChange={(e) => {
              const c = normalizeBrandColor(e.target.value);
              if (c) onChange(c);
            }}
            className="absolute inset-0 opacity-0 cursor-pointer"
          />
        </label>
      </div>
      <div
        data-testid="brand-sample"
        className="rounded-[18px] px-4 py-3 flex items-end justify-between gap-3"
        style={{ backgroundColor: theme.quote.bg, color: theme.quote.fg }}
      >
        <div className="min-w-0">
          <div className="text-[11px] font-mono uppercase tracking-[0.08em]" style={{ color: theme.quote.accent }}>{t('Quote')}</div>
          <div className="text-lg font-extrabold uppercase leading-tight [overflow-wrap:break-word]">{t('Your client sees this')}</div>
        </div>
        <span className="text-[11px] font-mono uppercase tracking-[0.08em] rounded-full px-3 py-2 shrink-0" style={{ background: theme.action.bg, color: theme.action.fg }}>{t('Accept')}</span>
      </div>
    </div>
  );
}
