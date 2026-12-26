import React from 'react';
import { LANGUAGES, useT, type Locale } from '@/lib/i18n';
import { Selector } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';

/** "Client language" chips (EN IT ES FR DE PT) for documents sent to a client. */
export const DocLanguagePicker: React.FC<{
  value: Locale;
  onChange: (l: Locale) => void;
  className?: string;
  labelClassName?: string;
}> = ({ value, onChange, className, labelClassName }) => {
  const t = useT();
  return (
    <div className={cn('flex flex-col gap-2', className)} role="group" aria-label={t('Client language')}>
      <span className={cn('bw-label-sm text-muted-foreground', labelClassName)}>{t('Client language')}</span>
      <div className="flex flex-wrap gap-2">
        {LANGUAGES.map((l) => (
          <Selector
            key={l.id}
            size="md"
            selected={value === l.id}
            // What is written on it comes first, so it can be said out loud to press it (WCAG 2.5.3).
            ariaLabel={`${l.id.toUpperCase()} ${l.name}`}
            onClick={() => onChange(l.id)}
          >
            {l.id.toUpperCase()}
          </Selector>
        ))}
      </div>
    </div>
  );
};

export default DocLanguagePicker;
