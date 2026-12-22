import React from 'react';
import { Plus, Trash2 } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { cn } from '@/app/components/ui/utils';
import type { QuotePackageOption } from '@/app/data/quotes';
import { clientInstrument, lineupName } from '@/lib/clientText';
import { getLocale, intlLocale, useT } from '@/lib/i18n';
import { builtinText } from '@/lib/i18n/builtins';
import { formatQuoteMoney } from '@/lib/services/quoteMath';
import { MiniNumber } from './MiniNumber';
import { firstOptionBelowExtras, firstUnpricedOption } from '@/lib/quoteOptionFloor';

/** The PDF's comparison page has room for four columns. */
export const MAX_QUOTE_OPTIONS = 4;

/** Values the option cards' pickers offer (owner, Dec 15); any other can be typed. */
const PICK_MUSICIANS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
const PICK_DISCOUNT = [0, 5, 10, 15, 20, 25, 30, 40, 50] as const;

/** A, B, C… the name each option goes by on the cards. */
export const optionLetter = (index: number): string => String.fromCharCode(65 + index);

export interface QuoteOptionsComparisonProps {
  options: QuotePackageOption[];
  currencySymbol: string;
  /** "incl. sales tax $120" under an option's price, or null when the quote has no tax. */
  taxCaption: (option: QuotePackageOption) => string | null;
  /** The tax row of the client's comparison table ("Sales tax", "VAT 22%"), or null. */
  taxRowLabel: string | null;
  onUpdate: (id: string, patch: Partial<QuotePackageOption>) => void;
  onRemove: (id: string) => void;
  onAdd: () => void;
  /** The band's pricing has not landed yet: no new option can be priced. */
  addDisabled?: boolean;
  /**
   * The quote's extras (travel, production, added items): every option includes
   * them, so no option's fee may be below (Codex audit 12-17 02 #7).
   */
  minGrossFee?: number;
}

/**
 * The options of a multi-option quote side by side (A, B, C), each with its final price and
 * how far it is from A, and under them the comparison as the client reads it in the PDF.
 */
export const QuoteOptionsComparison: React.FC<QuoteOptionsComparisonProps> = ({
  options,
  currencySymbol,
  taxCaption,
  taxRowLabel,
  onUpdate,
  onRemove,
  onAdd,
  addDisabled,
  minGrossFee = 0,
}) => {
  const t = useT();
  const money = (n: number) => formatQuoteMoney(n, currencySymbol, intlLocale());
  const base = options[0];
  const canAdd = options.length < MAX_QUOTE_OPTIONS;

  const difference = (opt: QuotePackageOption, idx: number): string => {
    if (idx === 0 || !base) return t('Base option');
    const d = Math.round((opt.totalWithVat - base.totalWithVat) * 100) / 100;
    if (d === 0) return t('Same price as {letter}', { letter: 'A' });
    return d > 0
      ? t('+{amount} vs {letter}', { amount: money(d), letter: 'A' })
      : t('−{amount} vs {letter}', { amount: money(-d), letter: 'A' });
  };

  const depositPct = options.find(o => o.depositAmount > 0)?.depositPercentage ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <div
        role="list"
        aria-label={t('Options side by side')}
        className="grid grid-flow-col auto-cols-[minmax(14rem,1fr)] gap-3 overflow-x-auto snap-x snap-mandatory overscroll-x-contain pb-1 [scrollbar-width:none]"
      >
        {options.map((opt, idx) => {
          const letter = optionLetter(idx);
          const belowExtras = firstOptionBelowExtras([opt], minGrossFee) === 0;
          // Codex delta 12-17 (B1): an emptied fee reads 0, which is no price (the wizard won't save it).
          const unpriced = firstUnpricedOption([opt]) === 0;
          const name = builtinText(opt.name || opt.label) ?? '';
          const caption = taxCaption(opt);
          const diff = difference(opt, idx);
          return (
            <div
              key={opt.id}
              role="listitem"
              aria-label={t('Option {letter}', { letter })}
              data-testid="quote-option-card"
              className="snap-start min-w-0 flex flex-col gap-3 p-4 rounded-[16px] bg-background border border-border"
            >
              <div className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="grid place-items-center shrink-0 size-8 rounded-full bg-surface-inverse text-surface-inverse-foreground bw-label-md"
                >
                  {letter}
                </span>
                <input
                  type="text"
                  value={name}
                  aria-label={t('Option {letter} name', { letter })}
                  placeholder={t('Option {letter}', { letter })}
                  onChange={e => onUpdate(opt.id, { name: e.target.value })}
                  className="flex-1 min-w-0 h-9 px-2 -mx-1 rounded-[10px] bg-transparent bw-body-lg font-medium text-foreground truncate outline-none border border-transparent focus:border-foreground"
                />
                {options.length > 1 && (
                  <IconButton
                    size="sm"
                    variant="ghost"
                    label={t('Remove option {letter}', { letter })}
                    icon={<Trash2 />}
                    onClick={() => onRemove(opt.id)}
                  />
                )}
              </div>

              <div className="flex flex-col gap-0.5">
                <span className="bw-h2 tabular-nums [overflow-wrap:anywhere]" data-testid="quote-option-total">
                  {money(opt.totalWithVat)}
                </span>
                {caption && <span className="bw-body-sm text-muted-foreground">{caption}</span>}
                <span
                  data-testid="quote-option-diff"
                  className={cn(
                    'self-start mt-1 inline-flex items-center h-6 px-2.5 rounded-full bw-label-xs tabular-nums',
                    idx === 0 ? 'bg-field text-muted-foreground' : 'bg-surface-inverse text-surface-inverse-foreground',
                  )}
                >
                  {diff}
                </span>
                {/* 128: an option changed by hand stays as typed; the others follow the quote. */}
                {opt.auto === false && (
                  <span className="bw-body-sm text-muted-foreground" data-testid="quote-option-typed">
                    {t('Typed by you')}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1.5 min-w-0">
                  <span className="bw-label-xs text-muted-foreground">{t('Musicians')}</span>
                  <MiniNumber
                    size="sm"
                    label={t('Musicians for option {letter}', { letter })}
                    min="1"
                    value={opt.musiciansCount}
                    onChange={e => onUpdate(opt.id, { musiciansCount: Math.max(1, parseInt(e.target.value) || 1) })}
                    pick={{ options: PICK_MUSICIANS, onPick: n => onUpdate(opt.id, { musiciansCount: n }) }}
                  />
                </label>
                <label className="flex flex-col gap-1.5 min-w-0">
                  <span className="bw-label-xs text-muted-foreground">{t('Discount')}</span>
                  <MiniNumber
                    size="sm"
                    label={t('Discount for option {letter}', { letter })}
                    suffix="%"
                    min="0"
                    max="90"
                    value={opt.discountPercent}
                    onChange={e =>
                      onUpdate(opt.id, { discountPercent: Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)) })
                    }
                    pick={{ options: PICK_DISCOUNT, onPick: n => onUpdate(opt.id, { discountPercent: n }), format: n => `${n}%` }}
                  />
                </label>
                <label className="flex flex-col gap-1.5 min-w-0 col-span-2">
                  <span className="bw-label-xs text-muted-foreground">{t('Gross fee')}</span>
                  <MiniNumber
                    size="sm"
                    label={t('Gross fee for option {letter}', { letter })}
                    prefix={currencySymbol}
                    value={opt.grossFee}
                    aria-invalid={belowExtras || unpriced ? true : undefined}
                    aria-describedby={belowExtras ? `${opt.id}-below-extras` : undefined}
                    onChange={e => onUpdate(opt.id, { grossFee: Math.max(0, parseFloat(e.target.value) || 0) })}
                  />
                  {belowExtras && (
                    <span id={`${opt.id}-below-extras`} role="alert" className="bw-body-sm text-destructive">
                      {t('At least {amount}: every option includes the extras on this quote.', { amount: money(minGrossFee) })}
                    </span>
                  )}
                </label>
                <label className="flex flex-col gap-1.5 min-w-0 col-span-2">
                  <span className="bw-label-xs text-muted-foreground">{t('Lineup / instrumentation')}</span>
                  <input
                    type="text"
                    value={opt.instrumentsText ?? ''}
                    aria-label={t('Lineup for option {letter}', { letter })}
                    onChange={e => onUpdate(opt.id, { instrumentsText: e.target.value })}
                    className="h-9 px-3 rounded-full bg-field border border-border bw-body-sm text-foreground outline-none focus:border-foreground"
                  />
                </label>
              </div>
            </div>
          );
        })}

        {canAdd && (
          <div role="listitem" className="snap-start min-w-0 flex">
            <button
              type="button"
              onClick={onAdd}
              disabled={addDisabled}
              className="flex-1 min-h-[12rem] flex flex-col items-center justify-center gap-2 rounded-[16px] border-2 border-dashed border-border text-muted-foreground hover:text-foreground hover:border-foreground disabled:opacity-40 transition-colors"
            >
              <Plus className="w-5 h-5" />
              <span className="bw-label-sm">{t('Add option {letter}', { letter: optionLetter(options.length) })}</span>
            </button>
          </div>
        )}
      </div>

      {options.length > 0 && (
        <figure className="flex flex-col gap-2 m-0" aria-label={t('What the client sees')}>
          <figcaption className="flex flex-col gap-0.5">
            <span className="bw-label-sm text-foreground">{t('What the client sees')}</span>
            <span className="bw-body-sm text-muted-foreground">{t('The comparison page of the PDF, one column per option.')}</span>
          </figcaption>
          <div className="overflow-x-auto rounded-[12px] border border-border bg-white text-[#111111]">
            <table className="w-full min-w-[18rem] border-collapse text-left bw-body-sm" data-testid="quote-options-client-preview">
              <thead>
                <tr className="bg-[#111111] text-white">
                  <th scope="col" className="px-3 py-2 bw-label-xs font-semibold">{t('Package Overview')}</th>
                  {options.map((opt, idx) => (
                    <th key={opt.id} scope="col" className="px-3 py-2 bw-label-xs font-semibold text-center">
                      {builtinText(opt.name || opt.label) || t('Option {letter}', { letter: optionLetter(idx) })}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-black/10">
                  <th scope="row" className="px-3 py-2 font-semibold">{t('Band Lineup')}</th>
                  {options.map(opt => (
                    <td key={opt.id} className="px-3 py-2 text-center">{lineupName(opt.musiciansCount, getLocale())}</td>
                  ))}
                </tr>
                <tr className="border-b border-black/10">
                  <th scope="row" className="px-3 py-2 font-semibold">{t('Instrumentation')}</th>
                  {options.map(opt => (
                    <td key={opt.id} className="px-3 py-2 text-center text-black/70">
                      {clientInstrument(builtinText(opt.instrumentsText || opt.instrumentsSummary)) || '—'}
                    </td>
                  ))}
                </tr>
                {taxRowLabel && (
                  <tr className="border-b border-black/10">
                    <th scope="row" className="px-3 py-2 font-semibold">{taxRowLabel}</th>
                    {options.map(opt => (
                      <td key={opt.id} className="px-3 py-2 text-center tabular-nums">{money(opt.vatAmount)}</td>
                    ))}
                  </tr>
                )}
                <tr className="bg-black/5 border-y-2 border-[#111111]">
                  <th scope="row" className="px-3 py-2 font-bold">{t('Total')}</th>
                  {options.map(opt => (
                    <td key={opt.id} className="px-3 py-2 text-center font-bold tabular-nums">{money(opt.totalWithVat)}</td>
                  ))}
                </tr>
                {depositPct > 0 && (
                  <tr>
                    <th scope="row" className="px-3 py-2 font-normal">{t('Advance Deposit ({percent}%)', { percent: depositPct })}</th>
                    {options.map(opt => (
                      <td key={opt.id} className="px-3 py-2 text-center tabular-nums">{money(opt.depositAmount)}</td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </figure>
      )}
    </div>
  );
};

export default QuoteOptionsComparison;
