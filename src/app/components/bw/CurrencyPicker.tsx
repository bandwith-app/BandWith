import React, { useId } from 'react';
import { Check } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { CURRENCIES, currencyName, type CurrencyCode } from '@/lib/currency';
import { useT } from '@/lib/i18n';

/**
 * The currency of a new band, on the form that makes it: already the one of
 * where the device is, and another one is one tap away. Native radio buttons,
 * so arrow keys and screen readers work as everywhere.
 */
export const CurrencyPicker: React.FC<{ value: CurrencyCode; onChange: (code: CurrencyCode) => void; disabled?: boolean }> = ({ value, onChange, disabled }) => {
  const t = useT();
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-2 min-w-0" disabled={disabled} aria-describedby={`${id}-hint`} data-testid="band-currency">
      <legend className="bw-label-sm text-muted-foreground mb-2">{t('Currency')}</legend>
      {/* With large text the choices take a second line; none is cut. */}
      <div className="flex flex-wrap gap-1 p-1 rounded-[28px] bg-card">
        {CURRENCIES.map((c) => (
          <label
            key={c.code}
            className={cn(
              'relative flex-1 min-w-fit min-h-11 px-2 flex items-center justify-center gap-1.5 rounded-full bw-button-sm whitespace-nowrap cursor-pointer transition-colors',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-foreground',
              value === c.code ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-foreground',
            )}
          >
            <input
              type="radio"
              name={id}
              value={c.code}
              checked={value === c.code}
              onChange={() => onChange(c.code)}
              aria-label={`${c.code}, ${currencyName(c.code)}`}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
            {value === c.code && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden />}
            <span aria-hidden>{c.symbol.trim() === c.code ? c.code : `${c.code} ${c.symbol}`}</span>
          </label>
        ))}
      </div>
      <p id={`${id}-hint`} className="bw-body-sm text-muted-foreground">
        {t('For your fees and quotes. You can change it later in Settings.')}
      </p>
    </fieldset>
  );
};
