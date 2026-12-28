import React, { useEffect, useState } from 'react';
import { PillButton, PillField } from '@/app/components/bw';
import { BwSheet } from '@/app/components/bw/Screen';
import { useConfirm } from '@/app/components/bw/Sheets';
import { RotateCcw } from '@/app/components/icons';
import { amountField, amountKeys } from '@/lib/amount';
import { localDecimal, useT } from '@/lib/i18n';
import { paymentOver } from '@/lib/paymentLimit';
import { useMarkPaid } from './useMarkPaid';

export interface RecordPaymentSheetProps {
  eventId: string;
  title?: string | null;
  open: boolean;
  onClose: () => void;
  price: number;
  /** What has come in so far. */
  came: number;
  /** Marked paid already, with a rest to collect: that is taken back with the card's Undo. */
  markedPaid?: boolean;
  currency?: string;
  money: (n: number) => string;
  onChanged?: () => void;
}

/** A gig with no quote: the client paid a part of it (F10). The quote's deposit has its own sheet. */
export const RecordPaymentSheet: React.FC<RecordPaymentSheetProps> = ({ eventId, title, open, onClose, price, came, markedPaid, currency, money, onChanged }) => {
  const t = useT();
  const payment = useMarkPaid(onChanged);
  const [confirmSheet, confirm] = useConfirm();
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (open) setTyped('');
  }, [open]);
  const field = amountField(typed);
  const value = field.value;
  const total = Math.round((came + (value ?? 0)) * 100) / 100;
  const rest = Math.round((price - total) * 100) / 100;
  const over = value == null ? null : paymentOver(price, total);
  const busy = payment.busy === eventId;

  const save = async () => {
    if (value == null || over === 'far' || busy) return;
    if (over && !(await confirm({
      title: t('More than the total?'),
      body: t('With it the client has paid {amount}, and the price is {total}. Save it if tips or extra hours are in it.', { amount: money(total), total: money(price) }),
      confirmLabel: t('Save anyway'),
      cancelLabel: t('Change the amount'),
      zIndex: 200,
    }))) return;
    if (await payment.part(eventId, value)) onClose();
  };
  const row = (label: string, n: number) => (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="bw-body-md text-muted-foreground">{label}</dt>
      <dd className="bw-label-md tabular-nums">{money(n)}</dd>
    </div>
  );
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      closeLabel={t('Close sheet')}
      zIndex={180}
      overline={title || undefined}
      title={t('Record a payment')}
      footer={
        <div className="flex flex-col gap-2">
          <PillButton variant="primary" loading={busy} disabled={value == null || over === 'far' || !payment.online} onClick={() => void save()}>
            {t('Save')}
          </PillButton>
          {came > 0 && !markedPaid && (
            <PillButton variant="outline" disabled={busy || !payment.online} onClick={() => void payment.back(eventId).then((ok) => ok && onClose())}>
              <RotateCcw className="w-4 h-4" aria-hidden />
              {t('Mark as not received')}
            </PillButton>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <dl className="flex flex-col gap-2 rounded-[20px] bg-card p-4">
          {row(t('Price'), price)}
          {came > 0 && row(t('Already received'), came)}
          {row(t('Still to collect'), Math.max(0, price - came))}
        </dl>
        <PillField
          label={t('Amount received')}
          inputMode="decimal"
          value={typed}
          onChange={(e) => setTyped(amountKeys(e.target.value))}
          error={
            field.invalid ? t('Enter an amount, like {example}.', { example: localDecimal('1250.50') })
              : over === 'far' ? t('That’s far more than the price. Check the amount.') : undefined
          }
          trailing={currency ? <span className="bw-label-sm text-muted-foreground">{currency}</span> : undefined}
        />
        {value != null && !over && (
          <p className="bw-body-sm" role="status">
            {rest > 0 ? t('Then {rest} is still to collect.', { rest: money(rest) }) : t('With this the gig is paid in full.')}
            {/* One day for the parts before the last: said, since the year's income goes by it. */}
            {rest > 0 && came > 0 && !markedPaid && <> {t('It is added to the {amount} already received, and counts on that day.', { amount: money(came) })}</>}
          </p>
        )}
        {!payment.online && <p className="bw-body-sm text-muted-foreground">{t('Needs internet: you’re offline.')}</p>}
      </div>
      {confirmSheet}
    </BwSheet>
  );
};
