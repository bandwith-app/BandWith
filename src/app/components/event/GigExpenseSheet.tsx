import React, { useEffect, useMemo, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw/Form';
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
import { addGigExpense, updateGigExpense, type GigExpense } from '@/lib/services/transactions';
import { Trash2 } from '@/app/components/icons';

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

/**
 * Review L10: "Commission" in English and in each app language (src/lib/i18n/locales). A title
 * the app made ("Comisión 10%") is told from one the admin typed whatever language it was made in.
 */
export const COMMISSION_WORDS = ['Commission', 'Commissione', 'Comisión', 'Provision', 'Comissão'] as const;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True for a commission title the app made ("Commission 10%"), in any app language; `current`: today's label. */
export const isAutoCommissionTitle = (title: string, current?: string): boolean => {
  const words = [...new Set([current, ...COMMISSION_WORDS].filter((w): w is string => !!w))].map(escapeRe).join('|');
  return new RegExp(`^(?:${words}) [0-9]+([.,][0-9]+)?\\s?%$`).test(title.trim());
};

const num = (v: string): number => {
  const n = parseAmount(v);
  return n != null && Number.isFinite(n) && n > 0 ? n : 0;
};

/** The saved category as one of the chips (older rows: lowercase, or one of the ledger's). */
/** The fields as one string, to tell an edited sheet from the one that opened. */
const snapshot = (...fields: string[]) => JSON.stringify(fields.map((f) => f.trim()));

const chipOf = (category: string | null | undefined): GigExpenseCategory => {
  const c = String(category || '').toUpperCase();
  return (GIG_EXPENSE_CATEGORIES as readonly string[]).includes(c) ? (c as GigExpenseCategory) : 'OTHER';
};

/**
 * "+ Expense" on a gig (plan F2, admins only): mileage (distance × the rate,
 * the IRS rate prefilled for US bands), the agency's commission as a % of
 * the fee, or an amount. Saved on the gig as a ledger expense.
 *
 * 185: with `expense` the same sheet corrects one already saved (its fields
 * filled in, Save and Delete).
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
  /** 185: the expense to edit; none adds a new one. */
  expense?: GigExpense | null;
  /** 185: Delete in the edit sheet (the caller asks first). */
  onDelete?: (id: string) => void;
  deleting?: boolean;
  /** Review L6: the delete asked here failed: what to say. */
  deleteError?: string | null;
}> = ({ open, onClose, onSaved, bandId, eventId, date, fee, unit, formatMoney, expense = null, onDelete, deleting = false, deleteError = null }) => {
  const t = useT();
  const labels = useExpenseLabels();
  // Review L5: a mileage row keeps the unit it was saved in (the band may drive the other one now).
  const distUnit: DistanceUnit = expense?.distance != null && expense.distance_unit ? expense.distance_unit : unit;
  const irsRate = distUnit === 'mi' ? irsMileageRate(date) : null;
  const [category, setCategory] = useState<GigExpenseCategory>('TRAVEL');
  const [title, setTitle] = useState('');
  const [distance, setDistance] = useState('');
  const [rate, setRate] = useState('');
  const [pct, setPct] = useState('');
  const [amount, setAmount] = useState('');
  // What the fields held when the sheet opened: anything else is unsaved (Dec 20 feedback 23).
  const [initial, setInitial] = useState('');
  // 185: a travel expense saved as an amount (no distance) is edited as an amount.
  const [travelAsAmount, setTravelAsAmount] = useState(false);
  const mileage = category === 'TRAVEL' && !travelAsAmount;
  // Review M2: a commission is a percent of the fee only when there is a fee; else it's an amount.
  const commissionPct = category === 'COMMISSION' && fee > 0;
  // Review M2: an edited commission keeps its saved amount until its percent is changed.
  const [pctTouched, setPctTouched] = useState(false);
  const commissionAuto = (title: string) => isAutoCommissionTitle(title, labels.COMMISSION);

  useEffect(() => {
    if (!open) return;
    persist.reset();
    if (expense) {
      const c = chipOf(expense.category);
      const hasDistance = expense.distance != null && !!expense.distance_unit;
      setCategory(c);
      // Review M2: "Commission 10%" was made up by the app: it follows the percent, not kept as typed.
      setTitle(c === 'COMMISSION' && commissionAuto(expense.title || '') ? '' : expense.title || '');
      setDistance(hasDistance ? String(expense.distance) : '');
      setRate(hasDistance ? String(expense.distance_rate ?? '') : irsRate != null ? String(irsRate) : '');
      setPct(c === 'COMMISSION' && fee > 0 ? String(Math.round((expense.amount * 10000) / fee) / 100) : '');
      setAmount(String(expense.amount));
      setTravelAsAmount(c === 'TRAVEL' && !hasDistance);
      setPctTouched(false);
      setInitial(snapshot(c, c === 'COMMISSION' && commissionAuto(expense.title || '') ? '' : expense.title || '', hasDistance ? String(expense.distance) : '',
        hasDistance ? String(expense.distance_rate ?? '') : irsRate != null ? String(irsRate) : '',
        c === 'COMMISSION' && fee > 0 ? String(Math.round((expense.amount * 10000) / fee) / 100) : '', String(expense.amount)));
      return;
    }
    setCategory('TRAVEL');
    setTitle('');
    setDistance('');
    setRate(irsRate != null ? String(irsRate) : '');
    setPct('');
    setAmount('');
    setTravelAsAmount(false);
    setPctTouched(false);
    setInitial(snapshot('TRAVEL', '', '', irsRate != null ? String(irsRate) : '', '', ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, expense?.id]);

  const pickCategory = (c: GigExpenseCategory) => {
    setCategory(c);
    setTravelAsAmount(false);
  };

  const total = useMemo(() => {
    if (mileage) return mileageAmount(num(distance), num(rate));
    if (commissionPct) {
      if (!pctTouched && expense && chipOf(expense.category) === 'COMMISSION') return expense.amount;
      return Math.round(fee * num(pct)) / 100;
    }
    return num(amount);
  }, [category, mileage, commissionPct, pctTouched, expense, distance, rate, pct, amount, fee]);

  // An expense isn't queued offline: no signal, the button is off and says why first (C-15).
  const online = useOnline();
  // Something changed: every way out asks first (Dec 20 feedback 23).
  const dirty = open && initial !== '' && snapshot(category, title, distance, rate, pct, amount) !== initial;
  const write = async () => {
    if (total <= 0) throw new Error('Nothing to save');
    const name = title.trim() || (commissionPct && num(pct) ? `${labels.COMMISSION} ${num(pct)}%` : labels[category]);
    // An edited expense keeps its own date.
    const day = expense?.date ? String(expense.date).slice(0, 10) : date;
    const row = mileage
      ? expenseRow({ bandId, eventId, date: day, category, title: name, distance: num(distance), unit: distUnit, rate: num(rate) })
      : expenseRow({ bandId, eventId, date: day, category, title: name, amount: total });
    const { error: err } = expense
      ? await updateGigExpense(expense.id, row, expense.distance != null)
      : await addGigExpense(row);
    if (err) throw err;
    onSaved();
  };
  // The sheet closes on save: "Saved" as the app toast; a failure stays by the button.
  // Closing in onSaved: Try again closes the sheet too once it saves.
  const persist = useSaveAction(write, { fallback: t('The expense was not saved'), toast: true, onSaved: () => onClose() });
  const save = () => {
    if (total <= 0 || !online || deleting) return;
    void persist.run();
  };
  // A new value: an old "not saved" no longer applies to it.
  const { reset: resetSave } = persist;
  useEffect(() => {
    resetSave();
  }, [category, title, distance, rate, pct, amount, resetSave]);

  return (
    <BwSheet
      open={open}
      onClose={onClose}
      // Above the Fee & payouts sheet (110) it opens from.
      zIndex={130}
      // The question's Save is the same save (one at a time, "Saved" or why not).
      // While it saves or deletes (busy) the sheet stays: it closes on success, or shows why not.
      leaveGuard={{ dirty, busy: persist.saving || deleting, onSave: total > 0 && online && !deleting ? () => persist.run() : undefined, saveError: persist.error }}
      overline={t('Admin only')}
      title={expense ? t('Edit expense') : t('Add expense')}
      footer={
        <div className="flex flex-col gap-2">
          {!online && <p className="bw-body-sm text-muted-foreground text-center">{t('Needs internet: you’re offline.')}</p>}
          <SaveStatus save={persist} />
          <PillButton variant="primary" onClick={save} disabled={total <= 0 || !online || deleting} loading={persist.saving}>
            {expense ? t('Save') : total > 0 ? t('Add {amount}', { amount: formatMoney(total) }) : t('Add expense')}
          </PillButton>
          {expense && onDelete && (
            <PillButton
              variant="danger"
              onClick={() => onDelete(expense.id)}
              disabled={persist.saving || !online}
              loading={deleting}
              icon={<Trash2 className="w-[18px] h-[18px]" />}
            >
              {t('Delete')}
            </PillButton>
          )}
        </div>
      }
    >
      <div className="dark flex flex-col gap-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('Kind of expense')}>
          {GIG_EXPENSE_CATEGORIES.map((c) => (
            <Selector key={c} size="sm" selected={category === c} onClick={() => pickCategory(c)}>
              {labels[c]}
            </Selector>
          ))}
        </div>

        {mileage ? (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <PillField
                label={distUnit === 'mi' ? t('Miles') : t('Kilometers')}
                inputMode="decimal"
                value={distance}
                onChange={(e) => setDistance(e.target.value)}
                placeholder="0"
              />
              <PillField
                label={distUnit === 'mi' ? t('Rate per mile') : t('Rate per km')}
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
        ) : commissionPct ? (
          <PillField
            label={t('Percent of the gig fee ({fee})', { fee: formatMoney(fee) })}
            inputMode="decimal"
            value={pct}
            onChange={(e) => {
              setPct(e.target.value);
              setPctTouched(true);
            }}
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
        {deleteError && <FormError>{deleteError}</FormError>}
      </div>
    </BwSheet>
  );
};
