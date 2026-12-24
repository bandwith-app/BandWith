import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteTransaction, getGigExpenses, type GigExpense } from '@/lib/services/transactions';
import { t } from '@/lib/i18n';
import { keptRead } from '@/lib/offline/keptCopy';
import { useBackOnline } from './useBackOnline';

/**
 * A gig's expenses (plan F2), admins only: loaded when `enabled`, reloaded
 * after an add, removed one by one. Members never ask (RLS would return
 * nothing anyway).
 */
export function useGigExpenses(eventId: string | undefined, enabled: boolean) {
  const [expenses, setExpenses] = useState<GigExpense[]>([]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Review L6: a delete that failed, for the screen it was asked from (the expense's id and what to say).
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const loadedFor = useRef<string | null>(null);
  /** The list is the copy kept on this device, read then (no signal). */
  const [savedAt, setSavedAt] = useState<number | null>(null);
  /** Not known what was spent: no total and no band fund may be told ("$0 spent" was never read). */
  const [unread, setUnread] = useState(false);

  useEffect(() => {
    if (!enabled || !eventId) {
      setExpenses([]);
      return;
    }
    let alive = true;
    void keptRead(`expenses:${eventId}`, null, () => getGigExpenses(eventId)).then(({ data, error: err, savedAt: at }) => {
      if (!alive) return;
      setUnread(!!err && loadedFor.current !== eventId);
      if (at && loadedFor.current === eventId) return;
      setSavedAt(at ?? null);
      // A reload with no answer keeps the list, and the expense open on it; another gig's never stays.
      if (!err || loadedFor.current !== eventId) setExpenses(data);
      if (!err && !at) loadedFor.current = eventId;
      setError(err ? err.message : null);
    });
    return () => {
      alive = false;
    };
  }, [eventId, enabled, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  useBackOnline(reload, savedAt !== null || !!error);

  const remove = useCallback(async (id: string) => {
    setDeleting(id);
    setDeleteError(null);
    const { error: err } = await deleteTransaction(id);
    setDeleting(null);
    if (err) {
      // A refusal is said in the app's words; anything else is most likely the connection.
      setDeleteError({ id, message: err.refused ? err.message : t('The expense was not deleted. Check your connection and try again.') });
      // Review L9: "…or it was already deleted": read the list again, so a row already gone leaves it.
      if (err.refused) setReloadKey((k) => k + 1);
      return false;
    }
    setExpenses((list) => list.filter((e) => e.id !== id));
    return true;
  }, []);

  const clearDeleteError = useCallback(() => setDeleteError(null), []);

  return { expenses, savedAt, unread, reload, remove, deleting, error, deleteError, clearDeleteError };
}
