import React, { useEffect, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/offline/useOnline';
import { PAYOUT_METHODS, payoutShortList, type PayoutMethod } from '@/lib/payouts';
import { getActiveCurrency, useCurrency } from '@/lib/currency';
import { PAYOUT_HANDLE_MAX, cleanHandle, needsHandle } from '@/lib/payLinks';
import { setMyPayoutPref, type PayoutPref } from '@/lib/services/payouts';
import { usePayoutWords } from '@/app/components/event/payoutWords';

/**
 * "How I get paid" (M1, migration 221): the person's preferred method and
 * where to send the money, set once for every band. Only they and the
 * admins of their bands' gigs ever read it (member_payout_prefs is own-row
 * only; admins go through bw_event_payout_prefs).
 */
export const PayoutPrefSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  current: PayoutPref | null;
  onSaved: (next: PayoutPref | null) => void;
  zIndex?: number;
}> = ({ open, onClose, current, onSaved, zIndex = 130 }) => {
  const t = useT();
  useCurrency();
  const { methods } = usePayoutWords();
  // D-8: the band currency's methods first; the rest (and IBAN) behind More methods.
  const currency = getActiveCurrency();
  const [allMethods, setAllMethods] = useState(false);
  const [method, setMethod] = useState<PayoutMethod | null>(null);
  const [handle, setHandle] = useState('');
  const [saving, setSaving] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMethod(current?.method ?? null);
    setHandle(current?.handle ?? '');
    setError(null);
    setAllMethods(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // What the handle is, by method.
  const handleLabel = (m: PayoutMethod): string => {
    switch (m) {
      case 'paypal':
        return t('PayPal.Me name or email');
      case 'venmo':
      case 'cashapp':
      case 'revolut':
      case 'wise':
        return t('Your {method} username', { method: methods[m] });
      case 'bank':
        // Dollars and pounds have no IBAN; a handle is enough (no account numbers, see the hint).
        return currency === 'EUR' || currency === 'CHF' ? t('IBAN or account details') : t('How to pay you');
      case 'upi':
        return t('UPI ID');
      case 'other':
        return t('How to pay you');
      default:
        return t('Email or phone number');
    }
  };

  const shortList = payoutShortList(currency);
  const shownMethods = allMethods
    ? PAYOUT_METHODS
    : [...shortList, ...PAYOUT_METHODS.filter((m) => !shortList.includes(m) && (m === method || m === current?.method))];
  const wantsHandle = !!method && needsHandle(method);
  const cleaned = method && wantsHandle ? cleanHandle(method, handle) : '';
  const ready = !!method && (!wantsHandle || !!cleaned);
  // Saving can't wait for a signal: off, and said, while offline (audit 12-15 C-15).
  const online = useOnline();

  const save = async (next: PayoutPref | null) => {
    if (saving) return;
    setSaving(next ? 'save' : 'remove');
    setError(null);
    const res = await setMyPayoutPref(next);
    setSaving(null);
    if (res.error) {
      setError(t('Could not save. Check your connection and try again.'));
      return;
    }
    onSaved(next ? res.data ?? next : null);
    onClose();
  };

  return (
    <BwSheet
      open={open}
      onClose={onClose}
      zIndex={zIndex}
      overline={t('Only you and your bands’ admins')}
      title={t('How I get paid')}
      footer={
        <PillButton variant="primary" disabled={!ready || !online} loading={saving === 'save'} onClick={() => method && void save({ method, handle: wantsHandle ? cleaned : null })}>
          {t('Save')}
        </PillButton>
      }
    >
      <div className="dark flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="bw-label-sm text-muted-foreground" id="payout-pref-method">
            {t('Preferred method')}
          </span>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="payout-pref-method">
            {shownMethods.map((m) => (
              <Selector key={m} size="md" selected={method === m} onClick={() => setMethod(m)}>
                {methods[m]}
              </Selector>
            ))}
            {!allMethods && shownMethods.length < PAYOUT_METHODS.length && (
              <Selector size="md" selected={false} onClick={() => setAllMethods(true)}>
                {t('More methods')}
              </Selector>
            )}
          </div>
        </div>

        {method && wantsHandle && (
          <PillField
            label={handleLabel(method)}
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            maxLength={PAYOUT_HANDLE_MAX}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            hint={
              method === 'bank' && currency !== 'EUR' && currency !== 'CHF'
                ? t('We suggest Zelle instead. Don’t type full account numbers here: the admins of all your bands can see this.')
                : t('The admin who pays you sees this, with the amount ready to send.')
            }
          />
        )}
        {method && !wantsHandle && <p className="bw-body-sm text-muted-foreground">{t('Nothing else to add: you are paid in person.')}</p>}

        <p className="bw-body-sm text-muted-foreground">
          {t('It is the same for all your bands. BandWith never moves money: whoever pays you does it in their own app.')}
        </p>

        {current && (
          <button
            type="button"
            disabled={!!saving || !online}
            onClick={() => void save(null)}
            className="self-start min-h-11 bw-label-sm underline underline-offset-4 cursor-pointer disabled:opacity-60"
          >
            {t('Remove my preference')}
          </button>
        )}
        {!online && <p className="bw-body-sm text-muted-foreground" data-testid="payout-pref-offline">{t('Needs internet: you’re offline.')}</p>}
        {error && <FormError>{error}</FormError>}
      </div>
    </BwSheet>
  );
};
