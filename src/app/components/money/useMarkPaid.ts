import { useState, useSyncExternalStore } from 'react';
import { showAppToast } from '@/lib/appToast';
import { useT } from '@/lib/i18n';
import { onDeviceAccountChange } from '@/lib/deviceAccount';
import { useOnline } from '@/lib/offline/useOnline';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import { GIG_PAID_CHANGED, MONEY_OWED, owedCount, recordPayment, setGigPaid, setRestPaid, setSaidPaid, takeBackPayments } from '@/lib/services/gigPayment';

/** Home, Money, the payouts it unlocks and the gig itself read the client's payment again. */
export const tellPaidChanged = () => {
  window.dispatchEvent(new Event(PAYOUTS_CHANGED));
  window.dispatchEvent(new Event(GIG_PAID_CHANGED));
};

const onOwed = (tell: () => void) => {
  window.addEventListener(MONEY_OWED, tell);
  // Each account counts its own.
  const off = onDeviceAccountChange(tell);
  return () => {
    window.removeEventListener(MONEY_OWED, tell);
    off();
  };
};
/** What an admin said of a client's money and waits on this device for a signal. */
export const useOwedCount = (): number => useSyncExternalStore(onOwed, owedCount, () => 0);

/**
 * "Mark as paid" for a gig with no final balance to close, the same from the gig, Money and the
 * reminder: the words of a quote's balance, and an Undo in the toast. `rest`: what was still to
 * collect after a price went up came in. `said`: how much an admin says the client paid. `part`: a part of
 * the money came in; `back`: it never did.
 */
export function useMarkPaid(onChanged?: () => unknown): {
  mark: (eventId: string, paid: boolean) => Promise<boolean>;
  rest: (eventId: string) => Promise<boolean>;
  said: (eventId: string, amount: number) => Promise<boolean>;
  part: (eventId: string, amount: number) => Promise<boolean>;
  back: (eventId: string) => Promise<boolean>;
  busy: string | null;
  online: boolean;
} {
  const t = useT();
  const online = useOnline();
  const [busy, setBusy] = useState<string | null>(null);
  const received = t('Balance marked as received');
  const reopened = t('Balance open again');
  const run = async (eventId: string, save: () => ReturnType<typeof setGigPaid>, told: string, undone: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(eventId);
    try {
      const { error, undo } = await save();
      if (error) {
        showAppToast(t('Could not save. Try again.'), 'error');
        return false;
      }
      tellPaidChanged();
      showAppToast(told, 'success', undo ? { label: t('Undo'), onClick: () => void takeBack(undo, undone) } : undefined);
      await onChanged?.();
      return true;
    } finally {
      setBusy(null);
    }
  };
  // From the toast, when the screen that marked it may be gone.
  const takeBack = async (undo: () => Promise<{ error: unknown }>, undone: string) => {
    const { error } = await undo();
    if (error) {
      showAppToast(t('Couldn’t undo. Try again.'), 'error', { label: t('Try again'), onClick: () => void takeBack(undo, undone) });
      return;
    }
    tellPaidChanged();
    showAppToast(undone, 'success');
    await onChanged?.();
  };
  return {
    mark: (eventId, paid) => (paid ? run(eventId, () => setGigPaid(eventId, true), received, reopened) : run(eventId, () => setGigPaid(eventId, false), reopened, received)),
    rest: (eventId) => run(eventId, () => setRestPaid(eventId), received, reopened),
    said: (eventId, amount) => run(eventId, () => setSaidPaid(eventId, amount), t('Saved'), t('Undone')),
    part: (eventId, amount) => run(eventId, () => recordPayment(eventId, amount), t('Payment recorded'), t('Payment taken back')),
    back: (eventId) => run(eventId, () => takeBackPayments(eventId), t('Payment taken back'), t('Payment recorded')),
    busy,
    online,
  };
}
