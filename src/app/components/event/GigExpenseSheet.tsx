import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { SaveStatus } from '@/app/components/bw/SaveStatus';
import { isRefusal, requireWritten, useSaveAction } from '@/lib/saveAction';
import { UserError } from '@/lib/userError';
import { useOnline } from '@/lib/offline/useOnline';
import { useT } from '@/lib/i18n';
import { parseAmount } from '@/lib/amount';
import { getActiveSymbol } from '@/lib/currency';
import { FIRST_GIG_EXPENSE_CATEGORY } from '@/lib/moneyFlow';
import {
  GIG_EXPENSE_CATEGORIES,
  expenseRow,
  irsMileageRate,
  mileageAmount,
  type DistanceUnit,
  type GigExpenseCategory,
} from '@/lib/gigExpenses';
import { addGigExpense, correctSentExpense, updateGigExpense, type GigExpense } from '@/lib/services/transactions';
import { sendOrKeep, waitingAction } from '@/lib/offline/keptActions';
import { generateClientId, isOfflineEventId } from '@/lib/offline/syncQueue';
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
 * the IRS rate prefilled for US bands, `us`), the agency's commission as a % of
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
  /** A US band (isUsBand): the IRS rate and its words. */
  us?: boolean;
  formatMoney: (n: number) => string;
  /** 185: the expense to edit; none adds a new one. */
  expense?: GigExpense | null;
  /** 185: Delete in the edit sheet (the caller asks first). */
  onDelete?: (id: string) => void;
  deleting?: boolean;
  /** Review L6: the delete asked here failed: what to say. */
  deleteError?: string | null;
}> = ({ open, onClose, onSaved, bandId, eventId, date, fee, unit, us = false, formatMoney, expense: shown = null, onDelete, deleting = false, deleteError = null }) => {
  const t = useT();
  const labels = useExpenseLabels();
  // The expense as this sheet opened with it, or as it is since someone else changed it: the save goes over it.
  const [newer, setNewer] = useState<GigExpense | null>(null);
  const [opened, setOpened] = useState<GigExpense | null>(shown);
  const expense = !shown ? null : newer?.id === shown.id ? newer : opened?.id === shown.id ? opened : shown;
  // Review L5: a mileage row keeps the unit it was saved in (the band may drive the other one now).
  const distUnit: DistanceUnit = expense?.distance != null && expense.distance_unit ? expense.distance_unit : unit;
  const irsRate = us && distUnit === 'mi' ? irsMileageRate(date) : null;
  const [category, setCategory] = useState<GigExpenseCategory>(FIRST_GIG_EXPENSE_CATEGORY);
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

  /** The sheet's fields for a saved expense. */
  const fieldsOf = (x: GigExpense) => {
    const c = chipOf(x.category);
    const hasDistance = x.distance != null && !!x.distance_unit;
    return {
      category: c,
      // Review M2: "Commission 10%" was made up by the app: it follows the percent, not kept as typed.
      title: c === 'COMMISSION' && commissionAuto(x.title || '') ? '' : x.title || '',
      distance: hasDistance ? String(x.distance) : '',
      rate: hasDistance ? String(x.distance_rate ?? '') : irsRate != null ? String(irsRate) : '',
      pct: c === 'COMMISSION' && fee > 0 ? String(Math.round((x.amount * 10000) / fee) / 100) : '',
      amount: String(x.amount),
      travelAsAmount: c === 'TRAVEL' && !hasDistance,
    };
  };
  const snapshotOf = (f: ReturnType<typeof fieldsOf>) => snapshot(f.category, f.title, f.distance, f.rate, f.pct, f.amount);
  /** What a save with no answer tried to write on this expense: it may be in. */
  const unanswered = useRef<{ id: string; values: Record<string, unknown> } | null>(null);
  /** The opened expense was just replaced by a newer one, under what is typed: the message about it stays. */
  const rebased = useRef(false);
  /** As the fields are now: they can be typed in while the save runs. */
  const typed = useRef({ category, travelAsAmount, distance, rate, pct, amount });
  typed.current = { category, travelAsAmount, distance, rate, pct, amount };
  /** Someone else changed what is being changed here: what was typed stays, the rest shows theirs, and saving again goes over it. */
  const takeNewer = (from: GigExpense, now: GigExpense) => {
    const was = fieldsOf(from);
    const is = fieldsOf(now);
    rebased.current = true;
    setNewer(now);
    setInitial(snapshotOf(is));
    // The kind goes with how it is measured, and both with the amount: mine if I changed any of them.
    const kept = (Object.keys(typed.current) as Array<keyof typeof typed.current>).some((k) => typed.current[k] !== was[k]);
    setTitle((v) => (v === was.title ? is.title : v));
    if (kept) return;
    setCategory(is.category);
    setDistance(is.distance);
    setRate(is.rate);
    setPct(is.pct);
    setAmount(is.amount);
    setTravelAsAmount(is.travelAsAmount);
    setPctTouched(false);
  };

  useEffect(() => {
    if (!open) return;
    persist.reset();
    unanswered.current = null;
    setNewer(null);
    setOpened(shown);
    if (shown) {
      const f = fieldsOf(shown);
      setCategory(f.category);
      setTitle(f.title);
      setDistance(f.distance);
      setRate(f.rate);
      setPct(f.pct);
      setAmount(f.amount);
      setTravelAsAmount(f.travelAsAmount);
      setPctTouched(false);
      setInitial(snapshotOf(f));
      return;
    }
    setCategory(FIRST_GIG_EXPENSE_CATEGORY);
    setTitle('');
    setDistance('');
    setRate(irsRate != null ? String(irsRate) : '');
    setPct('');
    setAmount('');
    setTravelAsAmount(false);
    setPctTouched(false);
    setInitial(snapshot('TRAVEL', '', '', irsRate != null ? String(irsRate) : '', '', ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shown?.id]);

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

  // A new expense waits on this device with no signal; correcting one already saved needs internet, and says so (C-15).
  const signal = useOnline();
  const isNew = !expense || !!expense.waiting;
  const online = signal || (isNew && !isOfflineEventId(eventId));
  /** The new expense's id, the same for every try: sent twice, it is there once. */
  const newId = useRef(generateClientId());
  /** What was sent with that id and said "not saved": one may have landed after all. `seen`: theirs, as it was shown when somebody had corrected that one. */
  const tried = useRef<{ rows: Record<string, unknown>[]; seen?: Record<string, unknown>; closed?: boolean }>({ rows: [] });
  useEffect(() => {
    if (!open) tried.current.closed = true;
  }, [open]);
  // Something changed: every way out asks first (Dec 20 feedback 23).
  const dirty = open && initial !== '' && snapshot(category, title, distance, rate, pct, amount) !== initial;
  const write = async (): Promise<{ kept: boolean }> => {
    if (total <= 0) throw new Error('Nothing to save');
    const name = title.trim() || (commissionPct && num(pct) ? `${labels.COMMISSION} ${num(pct)}%` : labels[category]);
    // An edited expense keeps its own date.
    const day = expense?.date ? String(expense.date).slice(0, 10) : date;
    const row = mileage
      ? expenseRow({ bandId, eventId, date: day, category, title: name, distance: num(distance), unit: distUnit, rate: num(rate) })
      : expenseRow({ bandId, eventId, date: day, category, title: name, amount: total });
    /** Someone else corrected it meanwhile: theirs is shown, and why mine isn't saved yet. */
    const askOver = (opened: GigExpense | null, changed: object) => {
      const now: GigExpense = { ...opened, ...(changed as GigExpense), amount: Number((changed as GigExpense).amount) || 0 };
      if (opened) takeNewer(opened, now);
      else tried.current.seen = changed as Record<string, unknown>;
      onSaved();
      const details = [now.title, labels[chipOf(now.category)], formatMoney(now.amount)].join(' · ');
      return new UserError(t('Someone else changed this transaction meanwhile. It’s now {details}. Yours isn’t saved yet: save again to keep yours.', { details }));
    };
    // Added with no signal and corrected before it was sent; sent meanwhile, it is corrected as any other.
    const stillWaits = !!expense?.waiting && !!(await waitingAction('add_expense', { row: { id: expense.id } }));
    if (expense && !stillWaits) {
      // A ledger category the chips don't have stays, unless another one is picked.
      if (chipOf(expense.category) === category) row.category = expense.category ?? row.category;
      const mine = unanswered.current?.id === expense.id ? unanswered.current.values : undefined;
      const res = await updateGigExpense(expense, row, mine);
      unanswered.current = res.error && !isRefusal(res.error) ? { id: expense.id, values: { ...mine, ...res.sent } } : null;
      if (res.changed) throw askOver(expense, res.changed);
      requireWritten(res);
    } else {
      // Opened again after "not saved": the same words are that one again, any others are another expense.
      const last = tried.current.rows[tried.current.rows.length - 1];
      if (!expense && last && tried.current.closed && JSON.stringify({ ...row, id: last.id }) !== JSON.stringify(last)) {
        newId.current = generateClientId();
        tried.current = { rows: [] };
      }
      tried.current.closed = false;
      const mine = { ...row, id: expense?.id ?? newId.current };
      const before = expense ? [] : tried.current.rows;
      if (!expense) tried.current.rows = [...before, mine];
      const out = await sendOrKeep(
        'add_expense',
        { eventId, row: mine, words: `${name}: ${formatMoney(Number(row.amount) || 0)}`, ...(expense ? { edited: true as const, mine: [{ ...expense }] } : before.length > 0 ? { edited: true as const, mine: before, ...(tried.current.seen ? { seen: tried.current.seen } : {}) } : {}) },
        async () => {
          const { error: err, already } = await addGigExpense(mine);
          if (err) throw err;
          if (!already) return;
          // It left the queue a moment ago, as it was before this correction; or an earlier Save of this new one had landed.
          const out = await (expense ? correctSentExpense(mine, [{ ...expense }]) : correctSentExpense(mine, before, tried.current.seen));
          if (out.error) throw out.error;
          if (out.changed) throw askOver(expense, out.changed);
        },
      );
      if (!expense) {
        newId.current = generateClientId();
        tried.current = { rows: [] };
      }
      onSaved();
      return { kept: 'kept' in out };
    }
    onSaved();
    return { kept: false };
  };
  // The sheet closes on save: "Saved" as the app toast; a failure stays by the button.
  // Closing in onSaved: Try again closes the sheet too once it saves.
  const persist = useSaveAction(write, { fallback: t('The expense was not saved'), toast: true, saved: (r) => (r.kept ? t('Saved on this device, sent when you’re back online.') : t('Saved')), onSaved: () => onClose() });
  const save = () => {
    if (total <= 0 || !online || deleting) return;
    void persist.run();
  };
  // A new value: an old "not saved" no longer applies to it.
  const { reset: resetSave } = persist;
  useEffect(() => {
    if (rebased.current) {
      rebased.current = false;
      return;
    }
    resetSave();
  }, [newer, category, title, distance, rate, pct, amount, resetSave]);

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
          <PillButton spoken={expense ? undefined : total > 0 ? t('Add {amount}', { amount: formatMoney(total) }) : t('Add expense')} variant="primary" onClick={save} idle={!!expense && !dirty && !persist.unsettled} disabled={total <= 0 || !online || deleting} loading={persist.saving}>
            {expense ? t('Save') : t('Add')}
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
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-x-2 gap-y-4" role="group" aria-label={t('Kind of expense')}>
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
