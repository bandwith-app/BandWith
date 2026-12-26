import React, { useState } from 'react';
import { PillField } from '@/app/components/bw';
import { Check } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { amountField, amountKeys } from '@/lib/amount';
import { localDecimal, useT } from '@/lib/i18n';

export interface AmountOption {
  label: string;
  value: number;
}

/**
 * "How much?" with the likely answers and an amount of one's own, never one already chosen for the admin.
 * `value`: null while nothing can be saved.
 */
export function useAmountChoice({ options, now, max, tooMuch }: { options: AmountOption[]; now?: number | null; max?: number; tooMuch?: string }) {
  const known = now == null ? -1 : options.findIndex((o) => o.value === now);
  const [picked, setPicked] = useState<number | 'other' | null>(now == null ? null : known < 0 ? 'other' : known);
  const [typed, setTyped] = useState(now != null && known < 0 ? localDecimal(String(now)) : '');
  const field = amountField(typed);
  const over = max != null && field.value != null && field.value > max;
  const value = picked === null ? null : picked === 'other' ? (over ? null : field.value) : options[picked].value;
  return { options, picked, setPicked, typed, setTyped, value, error: over ? tooMuch : undefined, invalid: field.invalid };
}

export const AmountChoice: React.FC<{ label: string; choice: ReturnType<typeof useAmountChoice>; money: (n: number) => string }> = ({ label, choice, money }) => {
  const t = useT();
  const row = (key: number | 'other', name: string, value?: number) => {
    const on = choice.picked === key;
    return (
      <button
        key={key}
        type="button"
        role="radio"
        aria-checked={on}
        onClick={() => choice.setPicked(key)}
        className={cn(
          'w-full min-h-14 flex items-center gap-3 px-4 py-3 rounded-[16px] text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
          on ? 'bg-surface-inverse text-surface-inverse-foreground' : 'bg-card text-card-foreground',
        )}
      >
        <span className="flex-1 min-w-0 bw-label-md [overflow-wrap:anywhere]">{name}</span>
        {value != null && <span className="bw-label-md tabular-nums">{money(value)}</span>}
        <Check className={cn('w-5 h-5 shrink-0', !on && 'opacity-0')} aria-hidden />
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label={label} className="flex flex-col gap-2">
        {choice.options.map((o, i) => row(i, o.label, o.value))}
        {row('other', t('Another amount'))}
      </div>
      {choice.picked === 'other' && (
        <PillField
          label={t('Amount')}
          inputMode="decimal"
          value={choice.typed}
          onChange={(e) => choice.setTyped(amountKeys(e.target.value))}
          error={choice.error ?? (choice.invalid ? t('Enter an amount, like {example}.', { example: localDecimal('1250.50') }) : undefined)}
        />
      )}
    </div>
  );
};
