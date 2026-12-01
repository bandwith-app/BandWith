import React, { useEffect, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';
import { PAYOUT_METHODS, PAYOUT_NOTE_MAX, asPayoutMethod, cleanPayoutNote, type PayoutDetails, type PayoutMethod } from '@/lib/payouts';
import { usePayoutWords } from './payoutWords';

const LAST_METHOD = 'bw-payout-method-v1';
const lastMethod = (): PayoutMethod | null => {
  try {
    return asPayoutMethod(localStorage.getItem(LAST_METHOD));
  } catch {
    return null;
  }
};

/**
 * "How and when" of a payout (plan F3, admins only): the method, the day the
 * money was sent (today unless changed, never later) and an optional note.
 * For one musician, for everyone still owed ("Mark all as paid"), or to
 * correct a payout already marked (`editing`). It records; it never pays.
 */
export const PayoutSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  /** "Marta C." or "4 musicians". */
  who: string;
  /** What they are paid, formatted. */
  amount: string;
  /** The admin's local day, YYYY-MM-DD: the default date and the latest allowed. */
  today: string;
  /** A payout already marked: start from it and offer "Save". */
  editing?: boolean;
  initial?: PayoutDetails | null;
  onConfirm: (details: PayoutDetails) => void;
  saving?: boolean;
  error?: string | null;
}> = ({ open, onClose, who, amount, today, editing, initial, onConfirm, saving, error }) => {
  const t = useT();
  const { methods } = usePayoutWords();
  const [method, setMethod] = useState<PayoutMethod | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    setMethod(initial ? initial.method : lastMethod());
    setPaidOn(initial?.paidOn || today);
    setNote(initial?.note || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(paidOn) && paidOn <= today;
  const confirm = () => {
    if (!dateOk || saving) return;
    try {
      if (method) localStorage.setItem(LAST_METHOD, method);
    } catch {
      /* private mode: nothing to remember */
    }
    onConfirm({ method, paidOn, note: cleanPayoutNote(note) });
  };

  return (
    <BwSheet
      open={open}
      onClose={onClose}
      // Above the Fee & payouts sheet (110) it opens from.
      zIndex={130}
      overline={t('Admin only')}
      title={editing ? t('Payout details') : t('Mark as paid')}
      footer={
        <PillButton variant="primary" onClick={confirm} disabled={!dateOk} loading={saving}>
          {editing ? t('Save') : t('Mark as paid')}
        </PillButton>
      }
    >
      <div className="dark flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 rounded-[20px] bg-foreground/[0.08] px-4 py-3">
          <span className="bw-label-sm truncate min-w-0">{who}</span>
          <span className="bw-label-md tabular-nums shrink-0">{amount}</span>
        </div>

        <div className="flex flex-col gap-2">
          <span className="bw-label-sm text-muted-foreground" id="payout-method-label">
            {t('How it was paid')}
          </span>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="payout-method-label">
            {PAYOUT_METHODS.map((m) => (
              <Selector key={m} size="md" selected={method === m} onClick={() => setMethod(method === m ? null : m)}>
                {methods[m]}
              </Selector>
            ))}
          </div>
        </div>

        <PillField
          label={t('Paid on')}
          type="date"
          value={paidOn}
          max={today}
          onChange={(e) => setPaidOn(e.target.value)}
          error={paidOn && !dateOk ? t('Pick today or an earlier day.') : null}
        />

        <PillField
          label={t('Note (optional)')}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={PAYOUT_NOTE_MAX}
          placeholder={t('Check number, who handed it over…')}
          hint={t('The musician sees this on their statement.')}
        />

        <p className="bw-body-sm text-muted-foreground">{t('BandWith keeps the record; it does not send money.')}</p>
        {error && <FormError>{error}</FormError>}
      </div>
    </BwSheet>
  );
};
