import React, { useEffect, useMemo, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { SaveStatus } from '@/app/components/bw/SaveStatus';
import { useSaveAction } from '@/lib/saveAction';
import { useOnline } from '@/lib/offline/useOnline';
import { useT } from '@/lib/i18n';
import { parseAmount } from '@/lib/amount';
import { getActiveSymbol } from '@/lib/currency';
import {
  GIG_EXPENSE_CATEGORIES,
  expenseRow,
  irsMileageRate,
  mileageAmount,
  type DistanceUnit,
  type GigExpenseCategory,
} from '@/lib/gigExpenses';
import { addGigExpense } from '@/lib/services/transactions';

/** Labels of the saved category ids (the ids stay English, like the ledger's). */
export function useExpenseLabels(): Record<GigExpenseCategory, string> {
  const t = useT();
  return {
    TRAVEL: t('Mileage'),
    RENTAL: t('Rental'),
    COMMISSION: t('Commission'),
    PARKING: t('Parking & tolls'),
    FOOD: t('Food'),
    EQUIPMENT: t('Gear'),
    OTHER: t('Other'),
  };
}

const num = (v: string): number => {
  const n = parseAmount(v);
  return n != null && Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * "+ Expense" on a gig (plan F2, admins only): mileage (distance × the rate,
 * the IRS rate prefilled for US bands), the agency's commission as a % of
 * the fee, or an amount. Saved on the gig as a ledger expense.
 */
export const GigExpenseSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  bandId: string;
  eventId: string;
  /** The gig's date (YYYY-MM-DD): the expense's date and the rate's. */
  date: string;
  /** The gig fee, for a commission in %. */
  fee: number;
  unit: DistanceUnit;
  formatMoney: (n: number) => string;
}> = ({ open, onClose, onSaved, bandId, eventId, date, fee, unit, formatMoney }) => {
  const t = useT();
  const labels = useExpenseLabels();
  const irsRate = unit === 'mi' ? irsMileageRate(date) : null;
  const [category, setCategory] = useState<GigExpenseCategory>('TRAVEL');
  const [title, setTitle] = useState('');
  const [distance, setDistance] = useState('');
  const [rate, setRate] = useState('');
  const [pct, setPct] = useState('');
  const [amount, setAmount] = useState('');

  useEffect(() => {
    if (!open) return;
    setCategory('TRAVEL');
    setTitle('');
    setDistance('');
    setRate(irsRate != null ? String(irsRate) : '');
    setPct('');
    setAmount('');
    persist.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const total = useMemo(() => {
    if (category === 'TRAVEL') return mileageAmount(num(distance), num(rate));
    if (category === 'COMMISSION') return Math.round(fee * num(pct)) / 100;
    return num(amount);
  }, [category, distance, rate, pct, amount, fee]);

  // An expense isn't queued offline: no signal, the button is off and says why first (C-15).
  const online = useOnline();
  // Something typed: every way out asks first (Dec 20 feedback 23).
  const dirty =
    open &&
    (category !== 'TRAVEL' || title.trim() !== '' || distance.trim() !== '' || pct.trim() !== '' || amount.trim() !== '' ||
      rate !== (irsRate != null ? String(irsRate) : ''));
  const write = async () => {
    if (total <= 0) throw new Error('Nothing to save');
    const name = title.trim() || (category === 'COMMISSION' && num(pct) ? `${labels.COMMISSION} ${num(pct)}%` : labels[category]);
    const row =
      category === 'TRAVEL'
        ? expenseRow({ bandId, eventId, date, category, title: name, distance: num(distance), unit, rate: num(rate) })
        : expenseRow({ bandId, eventId, date, category, title: name, amount: total });
    const { error: err } = await addGigExpense(row);
    if (err) throw err;
    onSaved();
  };
  // The sheet closes on save: "Saved" as the app toast; a failure stays by the button.
  // Closing in onSaved: Try again closes the sheet too once it saves.
  const persist = useSaveAction(write, { fallback: t('The expense was not saved'), toast: true, onSaved: () => onClose() });
  const save = () => {
    if (total <= 0 || !online) return;
    void persist.run();
  };
  // A new value: an old "not saved" no longer applies to it.
  const { reset: resetSave } = persist;
  useEffect(() => {
    resetSave();
  }, [category, title, distance, rate, pct, amount, resetSave]);
  // While it saves the sheet stays: it closes on success, or shows why not.
  const close = () => {
    if (!persist.saving) onClose();
  };

  return (
    <BwSheet
      open={open}
      onClose={close}
      // Above the Fee & payouts sheet (110) it opens from.
      zIndex={130}
      // The question's Save is the same save (one at a time, "Saved" or why not).
      leaveGuard={{ dirty: dirty && !persist.saving, onSave: total > 0 && online ? () => persist.run() : undefined, saveError: persist.error }}
      overline={t('Admin only')}
      title={t('Add expense')}
      footer={
        <div className="flex flex-col gap-2">
          {!online && <p className="bw-body-sm text-muted-foreground text-center">{t('Needs internet: you’re offline.')}</p>}
          <SaveStatus save={persist} />
          <PillButton variant="primary" onClick={save} disabled={total <= 0 || !online} loading={persist.saving}>
            {total > 0 ? t('Add {amount}', { amount: formatMoney(total) }) : t('Add expense')}
          </PillButton>
        </div>
      }
    >
      <div className="dark flex flex-col gap-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('Kind of expense')}>
          {GIG_EXPENSE_CATEGORIES.map((c) => (
            <Selector key={c} size="sm" selected={category === c} onClick={() => setCategory(c)}>
              {labels[c]}
            </Selector>
          ))}
        </div>

        {category === 'TRAVEL' ? (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <PillField
                label={unit === 'mi' ? t('Miles') : t('Kilometers')}
                inputMode="decimal"
                value={distance}
                onChange={(e) => setDistance(e.target.value)}
                placeholder="0"
              />
              <PillField
                label={unit === 'mi' ? t('Rate per mile') : t('Rate per km')}
                inputMode="decimal"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                placeholder="0"
              />
            </div>
            {irsRate != null && (
              <span className="bw-body-sm text-muted-foreground">
                {t('Prefilled with the IRS business rate on the gig date. A helper, not tax advice: change it if you use another.')}
              </span>
            )}
          </div>
        ) : category === 'COMMISSION' ? (
          <PillField
            label={t('Percent of the gig fee ({fee})', { fee: formatMoney(fee) })}
            inputMode="decimal"
            value={pct}
            onChange={(e) => setPct(e.target.value)}
            placeholder="10"
          />
        ) : (
          <PillField
            label={t('Amount')}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            icon={<span className="bw-body-lg text-muted-foreground w-5 text-center">{getActiveSymbol()}</span>}
          />
        )}

        <PillField label={t('Description (optional)')} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={labels[category]} maxLength={120} />

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-border">
          <span className="bw-label-sm text-muted-foreground">{t('Expense')}</span>
          <span className="bw-h2 tabular-nums">{formatMoney(total)}</span>
        </div>
      </div>
    </BwSheet>
  );
};
