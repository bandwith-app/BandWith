import { useState } from 'react';
import { showAppToast } from '@/lib/appToast';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/offline/useOnline';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import { GIG_PAID_CHANGED, setGigPaid } from '@/lib/services/gigPayment';

/**
 * "Mark as paid" for a gig with no final balance to close, the same from the gig, Money and the
 * reminder: the words of a quote's balance, and an Undo in the toast.
 */
export function useMarkPaid(onChanged?: () => unknown): { mark: (eventId: string, paid: boolean) => Promise<boolean>; busy: string | null; online: boolean } {
  const t = useT();
  const online = useOnline();
  const [busy, setBusy] = useState<string | null>(null);
  const mark = async (eventId: string, paid: boolean): Promise<boolean> => {
    if (busy) return false;
    setBusy(eventId);
    try {
      const { error } = await setGigPaid(eventId, paid);
      if (error) {
        showAppToast(t('Could not save. Try again.'), 'error');
        return false;
      }
      // Home, Money, the payouts it unlocks and the gig itself read it again.
      window.dispatchEvent(new Event(PAYOUTS_CHANGED));
      window.dispatchEvent(new Event(GIG_PAID_CHANGED));
      if (paid) showAppToast(t('Balance marked as received'), 'success', { label: t('Undo'), onClick: () => void takeBack(eventId) });
      else showAppToast(t('Balance open again'), 'success');
      await onChanged?.();
      return true;
    } finally {
      setBusy(null);
    }
  };
  // From the toast, when the screen that marked it may be gone.
  const takeBack = async (eventId: string) => {
    const { error } = await setGigPaid(eventId, false);
    if (error) {
      showAppToast(t('Couldn’t undo. Try again.'), 'error', { label: t('Try again'), onClick: () => void takeBack(eventId) });
      return;
    }
    window.dispatchEvent(new Event(PAYOUTS_CHANGED));
    window.dispatchEvent(new Event(GIG_PAID_CHANGED));
    showAppToast(t('Balance open again'), 'success');
    await onChanged?.();
  };
  return { mark, busy, online };
}
